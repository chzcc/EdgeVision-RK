#pragma once

#include "kernels/vector_index.hpp"

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <mutex>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

namespace ev {

struct StoredEvent {
    std::uint64_t event_id = 0;
    std::string rule_id;
    std::string rule_type;
    std::uint64_t track_id = 0;
    int class_id = -1;
    std::string class_name;
    float score = 0.0f;
    float x1 = 0.0f, y1 = 0.0f, x2 = 0.0f, y2 = 0.0f;
    std::uint64_t frame_id = 0;
    std::int64_t timestamp_us = 0;
    std::uint64_t crossing_count = 0;
    double dwell_s = 0.0;
    std::string top_tag;
    std::string description;
    std::string thumb_path;
    double e2e_ms = 0.0;
    double clip_ms = 0.0;
    double llm_ms = 0.0;
};

struct EventSearchResult {
    StoredEvent event;
    float score = 0.0f;
};

std::string json_escape_str(std::string_view input);
std::string stored_event_to_json(const StoredEvent& ev);

class EventStore {
public:
    EventStore(std::string store_dir, std::size_t embedding_dim = 512, std::size_t search_threads = 2);
    ~EventStore() = default;

    EventStore(const EventStore&) = delete;
    EventStore& operator=(const EventStore&) = delete;

    bool init();
    bool append(const StoredEvent& ev, const float* embedding);
    std::vector<StoredEvent> list_recent(std::size_t limit = 50) const;
    std::vector<EventSearchResult> search_by_embedding(const float* query_emb, std::size_t k,
                                                       double* search_us_out = nullptr);
    std::size_t event_count() const;
    std::size_t vector_count() const;
    const std::string& store_dir() const noexcept { return store_dir_; }
    const std::string& thumbs_dir() const noexcept { return thumbs_dir_; }

private:
    const std::string store_dir_;
    const std::string thumbs_dir_;
    const std::string jsonl_path_;
    const std::size_t dim_;
    mutable std::mutex mutex_;
    std::vector<StoredEvent> events_;
    VectorIndex index_;
    VectorSearchPool pool_;
};

// Lightweight POSIX poll-based HTTP/1.1 query server serving:
//   GET /health
//   GET /events?limit=N
//   GET /search?q=<urlencoded>&k=5
class HttpQueryServer {
public:
    using SearchFn = std::function<std::string(const std::string& query, std::size_t k)>;

    HttpQueryServer(std::string bind_addr, std::uint16_t port, EventStore& store, SearchFn search_fn);
    ~HttpQueryServer();

    HttpQueryServer(const HttpQueryServer&) = delete;
    HttpQueryServer& operator=(const HttpQueryServer&) = delete;

    bool start();
    void stop();
    std::uint16_t port() const noexcept { return actual_port_; }

private:
    void serve_loop();
    void handle_client(int client_fd);
    static std::string url_decode(std::string_view s);
    static std::string build_response(int status, const char* reason, const std::string& body);

    const std::string bind_addr_;
    const std::uint16_t requested_port_;
    EventStore& store_;
    SearchFn search_fn_;

    int listen_fd_ = -1;
    int wake_fds_[2] = {-1, -1};
    std::uint16_t actual_port_ = 0;
    std::atomic<bool> stopping_{false};
    std::thread server_thread_;
};

}  // namespace ev
