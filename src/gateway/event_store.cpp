#include "gateway/event_store.hpp"

#include <arpa/inet.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <unistd.h>

#include <algorithm>
#include <cerrno>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <locale>
#include <sstream>
#include <utility>

namespace ev {
namespace {

bool mkdir_p(const std::string& path) {
    if (path.empty()) return false;
    std::string cur;
    for (std::size_t i = 0; i < path.size(); ++i) {
        cur.push_back(path[i]);
        if (path[i] == '/' || i + 1 == path.size()) {
            if (cur == "/" || cur.empty()) continue;
            if (::mkdir(cur.c_str(), 0755) != 0 && errno != EEXIST) {
                return false;
            }
        }
    }
    return true;
}

int from_hex(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

bool send_exact(int fd, const char* data, std::size_t len) {
    std::size_t off = 0;
    while (off < len) {
        const ssize_t n = ::send(fd, data + off, len - off, MSG_NOSIGNAL);
        if (n < 0) {
            if (errno == EINTR) continue;
            return false;
        }
        off += static_cast<std::size_t>(n);
    }
    return true;
}

std::string query_param(std::string_view qs, std::string_view key) {
    std::size_t pos = 0;
    while (pos < qs.size()) {
        const auto amp = qs.find('&', pos);
        const auto pair = qs.substr(pos, amp == std::string_view::npos ? std::string_view::npos : amp - pos);
        const auto eq = pair.find('=');
        if (eq != std::string_view::npos && pair.substr(0, eq) == key) {
            return std::string(pair.substr(eq + 1));
        }
        if (amp == std::string_view::npos) break;
        pos = amp + 1;
    }
    return {};
}

}  // namespace

std::string json_escape_str(std::string_view input) {
    constexpr char hex[] = "0123456789abcdef";
    std::string out;
    out.reserve(input.size() + 2);
    out.push_back('"');
    for (unsigned char c : input) {
        if (c == '"') out.append("\\\"");
        else if (c == '\\') out.append("\\\\");
        else if (c == '\b') out.append("\\b");
        else if (c == '\f') out.append("\\f");
        else if (c == '\n') out.append("\\n");
        else if (c == '\r') out.append("\\r");
        else if (c == '\t') out.append("\\t");
        else if (c < 0x20) {
            out.append("\\u00");
            out.push_back(hex[c >> 4]);
            out.push_back(hex[c & 0xf]);
        } else {
            out.push_back(static_cast<char>(c));
        }
    }
    out.push_back('"');
    return out;
}

std::string stored_event_to_json(const StoredEvent& ev) {
    const auto fin = [](double v) { return std::isfinite(v) ? v : 0.0; };
    std::ostringstream oss;
    oss.imbue(std::locale::classic());
    oss << "{\"schema\":\"ev.gateway.event.v1\""
        << ",\"event_id\":" << ev.event_id
        << ",\"rule_id\":" << json_escape_str(ev.rule_id)
        << ",\"rule_type\":" << json_escape_str(ev.rule_type)
        << ",\"track_id\":" << ev.track_id
        << ",\"class_id\":" << ev.class_id
        << ",\"class_name\":" << json_escape_str(ev.class_name)
        << ",\"score\":" << fin(ev.score)
        << ",\"bbox\":[" << fin(ev.x1) << ',' << fin(ev.y1) << ',' << fin(ev.x2) << ',' << fin(ev.y2) << ']'
        << ",\"frame_id\":" << ev.frame_id
        << ",\"timestamp_us\":" << ev.timestamp_us
        << ",\"crossing_count\":" << ev.crossing_count
        << ",\"dwell_s\":" << fin(ev.dwell_s)
        << ",\"top_tag\":" << json_escape_str(ev.top_tag)
        << ",\"description\":" << json_escape_str(ev.description)
        << ",\"thumb_path\":" << json_escape_str(ev.thumb_path)
        << ",\"e2e_ms\":" << fin(ev.e2e_ms)
        << ",\"clip_ms\":" << fin(ev.clip_ms)
        << ",\"llm_ms\":" << fin(ev.llm_ms)
        << '}';
    return oss.str();
}

EventStore::EventStore(std::string store_dir, std::size_t embedding_dim, std::size_t search_threads)
    : store_dir_(std::move(store_dir)),
      thumbs_dir_(store_dir_ + "/thumbs"),
      jsonl_path_(store_dir_ + "/events.jsonl"),
      dim_(embedding_dim),
      index_(embedding_dim),
      pool_(search_threads > 0 ? search_threads : 1) {}

bool EventStore::init() {
    if (!mkdir_p(store_dir_) || !mkdir_p(thumbs_dir_)) return false;
    std::lock_guard<std::mutex> lock(mutex_);
    index_.reserve(1024);
    pool_.prepare(dim_, 64);
    return true;
}

bool EventStore::append(const StoredEvent& ev, const float* embedding) {
    const std::string line = stored_event_to_json(ev);
    std::lock_guard<std::mutex> lock(mutex_);
    const std::size_t idx = events_.size();
    events_.push_back(ev);
    if (embedding) {
        index_.add(idx, embedding);
    }
    std::ofstream out(jsonl_path_, std::ios::app);
    if (!out) return false;
    out << line << '\n';
    out.flush();
    return static_cast<bool>(out);
}

std::vector<StoredEvent> EventStore::list_recent(std::size_t limit) const {
    std::lock_guard<std::mutex> lock(mutex_);
    const std::size_t n = events_.size();
    const std::size_t take = std::min(n, limit);
    std::vector<StoredEvent> out;
    out.reserve(take);
    for (std::size_t i = 0; i < take; ++i) {
        out.push_back(events_[n - 1 - i]);
    }
    return out;
}

std::vector<EventSearchResult> EventStore::search_by_embedding(const float* query_emb, std::size_t k,
                                                               double* search_us_out) {
    if (!query_emb || k == 0) return {};
    std::lock_guard<std::mutex> lock(mutex_);
    if (index_.size() == 0) return {};
    const std::size_t clamped_k = std::min(k, std::size_t{64});
    std::vector<SearchHit> hits;
    const auto t0 = std::chrono::steady_clock::now();
    const SearchBackend backend = has_native_dotprod() ? SearchBackend::NeonDotProdI8 : SearchBackend::NeonFp32;
    pool_.top_k(index_, query_emb, clamped_k, backend, hits);
    const auto t1 = std::chrono::steady_clock::now();
    if (search_us_out) {
        *search_us_out = std::chrono::duration<double, std::micro>(t1 - t0).count();
    }
    std::vector<EventSearchResult> out;
    out.reserve(hits.size());
    for (const auto& h : hits) {
        if (h.id < events_.size()) {
            out.push_back({events_[h.id], h.score});
        }
    }
    return out;
}

std::size_t EventStore::event_count() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return events_.size();
}

std::size_t EventStore::vector_count() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return index_.size();
}

HttpQueryServer::HttpQueryServer(std::string bind_addr, std::uint16_t port,
                                 EventStore& store, SearchFn search_fn)
    : bind_addr_(std::move(bind_addr)),
      requested_port_(port),
      store_(store),
      search_fn_(std::move(search_fn)) {}

HttpQueryServer::~HttpQueryServer() {
    stop();
}

bool HttpQueryServer::start() {
    if (listen_fd_ >= 0) return false;
    if (::pipe(wake_fds_) != 0) return false;
    for (int fd : wake_fds_) {
        ::fcntl(fd, F_SETFD, FD_CLOEXEC);
        ::fcntl(fd, F_SETFL, O_NONBLOCK);
    }

    listen_fd_ = ::socket(AF_INET, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if (listen_fd_ < 0) return false;
    int reuse = 1;
    ::setsockopt(listen_fd_, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(requested_port_);
    if (bind_addr_.empty() || bind_addr_ == "0.0.0.0") {
        addr.sin_addr.s_addr = INADDR_ANY;
    } else if (::inet_pton(AF_INET, bind_addr_.c_str(), &addr.sin_addr) != 1) {
        ::close(listen_fd_);
        listen_fd_ = -1;
        return false;
    }

    if (::bind(listen_fd_, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0 ||
        ::listen(listen_fd_, 8) != 0) {
        ::close(listen_fd_);
        listen_fd_ = -1;
        return false;
    }
    socklen_t alen = sizeof(addr);
    if (::getsockname(listen_fd_, reinterpret_cast<sockaddr*>(&addr), &alen) == 0) {
        actual_port_ = ntohs(addr.sin_port);
    } else {
        actual_port_ = requested_port_;
    }

    stopping_.store(false, std::memory_order_release);
    server_thread_ = std::thread(&HttpQueryServer::serve_loop, this);
    return true;
}

void HttpQueryServer::stop() {
    stopping_.store(true, std::memory_order_release);
    if (wake_fds_[1] >= 0) {
        const char b = 1;
        while (::write(wake_fds_[1], &b, 1) < 0 && errno == EINTR) {}
    }
    if (server_thread_.joinable()) server_thread_.join();
    if (listen_fd_ >= 0) {
        ::close(listen_fd_);
        listen_fd_ = -1;
    }
    if (wake_fds_[0] >= 0) {
        ::close(wake_fds_[0]);
        wake_fds_[0] = -1;
    }
    if (wake_fds_[1] >= 0) {
        ::close(wake_fds_[1]);
        wake_fds_[1] = -1;
    }
}

void HttpQueryServer::serve_loop() {
    while (!stopping_.load(std::memory_order_acquire)) {
        pollfd fds[2]{
            {listen_fd_, POLLIN, 0},
            {wake_fds_[0], POLLIN, 0},
        };
        const int rc = ::poll(fds, 2, 200);
        if (rc <= 0) continue;
        if (fds[1].revents & POLLIN) break;
        if (fds[0].revents & POLLIN) {
            const int cfd = ::accept4(listen_fd_, nullptr, nullptr, SOCK_CLOEXEC);
            if (cfd >= 0) {
                handle_client(cfd);
                ::close(cfd);
            }
        }
    }
}

std::string HttpQueryServer::url_decode(std::string_view s) {
    std::string out;
    out.reserve(s.size());
    for (std::size_t i = 0; i < s.size(); ++i) {
        if (s[i] == '+') {
            out.push_back(' ');
        } else if (s[i] == '%' && i + 2 < s.size()) {
            const int hi = from_hex(s[i + 1]);
            const int lo = from_hex(s[i + 2]);
            if (hi >= 0 && lo >= 0) {
                out.push_back(static_cast<char>((hi << 4) | lo));
                i += 2;
            } else {
                out.push_back(s[i]);
            }
        } else {
            out.push_back(s[i]);
        }
    }
    return out;
}

std::string HttpQueryServer::build_response(int status, const char* reason, const std::string& body) {
    std::ostringstream oss;
    oss << "HTTP/1.1 " << status << ' ' << reason << "\r\n"
        << "Content-Type: application/json; charset=utf-8\r\n"
        << "Content-Length: " << body.size() << "\r\n"
        << "Connection: close\r\n\r\n"
        << body;
    return oss.str();
}

void HttpQueryServer::handle_client(int client_fd) {
    timeval tv{2, 0};
    ::setsockopt(client_fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    char buf[2048];
    const ssize_t n = ::recv(client_fd, buf, sizeof(buf) - 1, 0);
    if (n <= 0) return;
    buf[n] = '\0';

    std::string_view req(buf, static_cast<std::size_t>(n));
    const auto line_end = req.find("\r\n");
    const std::string_view first = req.substr(0, line_end);
    const auto sp1 = first.find(' ');
    const auto sp2 = sp1 == std::string_view::npos ? std::string_view::npos : first.find(' ', sp1 + 1);
    if (sp1 == std::string_view::npos || sp2 == std::string_view::npos) {
        const auto resp = build_response(400, "Bad Request", "{\"error\":\"malformed request\"}");
        send_exact(client_fd, resp.data(), resp.size());
        return;
    }

    const std::string_view target = first.substr(sp1 + 1, sp2 - sp1 - 1);
    const auto qpos = target.find('?');
    const std::string_view path = target.substr(0, qpos);
    const std::string_view qs = qpos == std::string_view::npos ? std::string_view{} : target.substr(qpos + 1);

    std::string resp;
    if (path == "/health") {
        std::ostringstream body;
        body << "{\"status\":\"ok\",\"events\":" << store_.event_count()
             << ",\"vector_size\":" << store_.vector_count() << '}';
        resp = build_response(200, "OK", body.str());
    } else if (path == "/events") {
        std::size_t limit = 50;
        const std::string lstr = query_param(qs, "limit");
        if (!lstr.empty()) limit = static_cast<std::size_t>(std::max(1, std::atoi(lstr.c_str())));
        const auto list = store_.list_recent(limit);
        std::ostringstream body;
        body << "{\"events\":[";
        for (std::size_t i = 0; i < list.size(); ++i) {
            if (i > 0) body << ',';
            body << stored_event_to_json(list[i]);
        }
        body << "],\"total\":" << store_.event_count() << '}';
        resp = build_response(200, "OK", body.str());
    } else if (path == "/search") {
        const std::string qraw = query_param(qs, "q");
        const std::string qtext = url_decode(qraw);
        std::size_t k = 5;
        const std::string kstr = query_param(qs, "k");
        if (!kstr.empty()) k = static_cast<std::size_t>(std::max(1, std::min(50, std::atoi(kstr.c_str()))));
        if (qtext.empty() || !search_fn_) {
            resp = build_response(400, "Bad Request", "{\"error\":\"missing query parameter q\"}");
        } else {
            resp = build_response(200, "OK", search_fn_(qtext, k));
        }
    } else {
        resp = build_response(404, "Not Found", "{\"error\":\"not found\"}");
    }
    send_exact(client_fd, resp.data(), resp.size());
}

}  // namespace ev
