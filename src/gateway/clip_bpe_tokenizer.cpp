#include "gateway/clip_bpe_tokenizer.hpp"

#include <algorithm>
#include <cctype>
#include <fstream>
#include <limits>
#include <sstream>
#include <utility>
#include <vector>

namespace ev {
namespace {

void append_utf8(std::string& out, std::uint32_t cp) {
    if (cp <= 0x7fu) {
        out.push_back(static_cast<char>(cp));
    } else if (cp <= 0x7ffu) {
        out.push_back(static_cast<char>(0xc0u | (cp >> 6)));
        out.push_back(static_cast<char>(0x80u | (cp & 0x3fu)));
    } else if (cp <= 0xffffu) {
        out.push_back(static_cast<char>(0xe0u | (cp >> 12)));
        out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3fu)));
        out.push_back(static_cast<char>(0x80u | (cp & 0x3fu)));
    } else {
        out.push_back(static_cast<char>(0xf0u | (cp >> 18)));
        out.push_back(static_cast<char>(0x80u | ((cp >> 12) & 0x3fu)));
        out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3fu)));
        out.push_back(static_cast<char>(0x80u | (cp & 0x3fu)));
    }
}

std::array<std::string, 256> make_byte_encoder() {
    std::array<bool, 256> present{};
    auto add_range = [&](int a, int b) {
        for (int i = a; i <= b; ++i) present[static_cast<std::size_t>(i)] = true;
    };
    add_range('!', '~');
    add_range(0xA1, 0xAC);
    add_range(0xAE, 0xFF);
    std::array<std::string, 256> table;
    std::uint32_t next_cp = 256;
    for (int b = 0; b < 256; ++b) {
        std::string s;
        if (present[static_cast<std::size_t>(b)]) {
            append_utf8(s, static_cast<std::uint32_t>(b));
        } else {
            append_utf8(s, next_cp++);
        }
        table[static_cast<std::size_t>(b)] = std::move(s);
    }
    return table;
}

int hex_val(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

bool parse_json_string(const std::string& src, std::size_t& pos, std::string& out) {
    if (pos >= src.size() || src[pos] != '"') return false;
    ++pos;
    out.clear();
    while (pos < src.size()) {
        const char c = src[pos++];
        if (c == '"') return true;
        if (c == '\\') {
            if (pos >= src.size()) return false;
            const char e = src[pos++];
            switch (e) {
            case '"': out.push_back('"'); break;
            case '\\': out.push_back('\\'); break;
            case '/': out.push_back('/'); break;
            case 'b': out.push_back('\b'); break;
            case 'f': out.push_back('\f'); break;
            case 'n': out.push_back('\n'); break;
            case 'r': out.push_back('\r'); break;
            case 't': out.push_back('\t'); break;
            case 'u': {
                if (pos + 4 > src.size()) return false;
                std::uint32_t cp = 0;
                for (int i = 0; i < 4; ++i) {
                    const int hv = hex_val(src[pos++]);
                    if (hv < 0) return false;
                    cp = (cp << 4) | static_cast<std::uint32_t>(hv);
                }
                if (cp >= 0xd800u && cp <= 0xdbffu && pos + 6 <= src.size() &&
                    src[pos] == '\\' && src[pos + 1] == 'u') {
                    pos += 2;
                    std::uint32_t lo = 0;
                    for (int i = 0; i < 4; ++i) {
                        const int hv = hex_val(src[pos++]);
                        if (hv < 0) return false;
                        lo = (lo << 4) | static_cast<std::uint32_t>(hv);
                    }
                    cp = 0x10000u + (((cp - 0xd800u) << 10) | (lo - 0xdc00u));
                }
                append_utf8(out, cp);
                break;
            }
            default:
                return false;
            }
        } else {
            out.push_back(c);
        }
    }
    return false;
}

void skip_ws(const std::string& src, std::size_t& pos) {
    while (pos < src.size() && std::isspace(static_cast<unsigned char>(src[pos]))) ++pos;
}

std::string pair_key(const std::string& a, const std::string& b) {
    std::string k;
    k.reserve(a.size() + 1 + b.size());
    k.append(a);
    k.push_back('\x1f');
    k.append(b);
    return k;
}

std::vector<std::string> split_utf8_chars(const std::string& s) {
    std::vector<std::string> out;
    std::size_t i = 0;
    while (i < s.size()) {
        const unsigned char b = static_cast<unsigned char>(s[i]);
        std::size_t len = 1;
        if ((b & 0xe0u) == 0xc0u) len = 2;
        else if ((b & 0xf0u) == 0xe0u) len = 3;
        else if ((b & 0xf8u) == 0xf0u) len = 4;
        if (i + len > s.size()) len = s.size() - i;
        out.push_back(s.substr(i, len));
        i += len;
    }
    return out;
}

// Matches CLIP regex: 's|'t|'re|'ve|'m|'ll|'d|[A-Za-z]+|[0-9]+|[^\sA-Za-z0-9]+
std::vector<std::string> regex_tokenize(std::string_view input) {
    std::string lowered;
    lowered.reserve(input.size());
    for (unsigned char c : input) {
        if (std::isspace(c)) {
            if (!lowered.empty() && lowered.back() != ' ') lowered.push_back(' ');
        } else {
            lowered.push_back(static_cast<char>(std::tolower(c)));
        }
    }
    while (!lowered.empty() && lowered.back() == ' ') lowered.pop_back();

    std::vector<std::string> tokens;
    std::size_t i = 0;
    while (i < lowered.size()) {
        if (lowered[i] == ' ') {
            ++i;
            continue;
        }
        // Contractions
        if (lowered[i] == '\'' && i + 1 < lowered.size()) {
            const std::string_view rest(lowered.data() + i, lowered.size() - i);
            bool matched = false;
            for (std::string_view c : {"'re", "'ve", "'ll", "'s", "'t", "'m", "'d"}) {
                if (rest.size() >= c.size() && rest.substr(0, c.size()) == c) {
                    tokens.emplace_back(c);
                    i += c.size();
                    matched = true;
                    break;
                }
            }
            if (matched) continue;
        }
        const unsigned char c = static_cast<unsigned char>(lowered[i]);
        if (c >= 'a' && c <= 'z') {
            const std::size_t start = i;
            while (i < lowered.size() && lowered[i] >= 'a' && lowered[i] <= 'z') ++i;
            tokens.push_back(lowered.substr(start, i - start));
        } else if (c >= '0' && c <= '9') {
            const std::size_t start = i;
            while (i < lowered.size() && lowered[i] >= '0' && lowered[i] <= '9') ++i;
            tokens.push_back(lowered.substr(start, i - start));
        } else {
            const std::size_t start = i;
            while (i < lowered.size()) {
                const unsigned char ch = static_cast<unsigned char>(lowered[i]);
                if (ch == ' ' || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) break;
                ++i;
            }
            tokens.push_back(lowered.substr(start, i - start));
        }
    }
    return tokens;
}

}  // namespace

bool ClipBpeTokenizer::load(const std::string& vocab_json_path, const std::string& merges_txt_path) {
    loaded_ = false;
    vocab_.clear();
    bpe_ranks_.clear();
    byte_encoder_ = make_byte_encoder();

    // Load vocab.json
    std::ifstream vf(vocab_json_path, std::ios::binary);
    if (!vf) return false;
    std::ostringstream vss;
    vss << vf.rdbuf();
    const std::string vtext = vss.str();

    std::size_t pos = 0;
    skip_ws(vtext, pos);
    if (pos >= vtext.size() || vtext[pos] != '{') return false;
    ++pos;
    vocab_.reserve(52000);
    std::string key;
    while (pos < vtext.size()) {
        skip_ws(vtext, pos);
        if (pos < vtext.size() && vtext[pos] == '}') break;
        if (!parse_json_string(vtext, pos, key)) return false;
        skip_ws(vtext, pos);
        if (pos >= vtext.size() || vtext[pos] != ':') return false;
        ++pos;
        skip_ws(vtext, pos);
        const std::size_t num_start = pos;
        if (pos < vtext.size() && vtext[pos] == '-') ++pos;
        while (pos < vtext.size() && std::isdigit(static_cast<unsigned char>(vtext[pos]))) ++pos;
        if (pos == num_start) return false;
        const auto id = static_cast<std::int32_t>(std::stoi(vtext.substr(num_start, pos - num_start)));
        vocab_.emplace(std::move(key), id);
        skip_ws(vtext, pos);
        if (pos < vtext.size() && vtext[pos] == ',') ++pos;
    }

    const auto sot_it = vocab_.find("<|startoftext|>");
    const auto eot_it = vocab_.find("<|endoftext|>");
    if (sot_it != vocab_.end()) sot_id_ = sot_it->second;
    if (eot_it != vocab_.end()) eot_id_ = eot_it->second;

    // Load merges.txt (skip header line, cap at 49152 - 256 - 2 = 48894 merges)
    std::ifstream mf(merges_txt_path);
    if (!mf) return false;
    std::string line;
    if (!std::getline(mf, line)) return false;  // header
    constexpr std::int32_t kMaxMerges = 49152 - 256 - 2;
    std::int32_t rank = 0;
    bpe_ranks_.reserve(kMaxMerges);
    while (rank < kMaxMerges && std::getline(mf, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        const auto sp = line.find(' ');
        if (sp == std::string::npos) continue;
        bpe_ranks_.emplace(pair_key(line.substr(0, sp), line.substr(sp + 1)), rank++);
    }

    loaded_ = !vocab_.empty() && !bpe_ranks_.empty();
    return loaded_;
}

std::string ClipBpeTokenizer::bpe(const std::string& token) const {
    if (token == "<|startoftext|>" || token == "<|endoftext|>") return token;
    auto word = split_utf8_chars(token);
    if (word.empty()) return {};
    word.back() += "</w>";
    if (word.size() == 1) return word[0];

    while (word.size() > 1) {
        std::int32_t best_rank = std::numeric_limits<std::int32_t>::max();
        std::string best_a, best_b;
        for (std::size_t i = 0; i + 1 < word.size(); ++i) {
            const auto it = bpe_ranks_.find(pair_key(word[i], word[i + 1]));
            if (it != bpe_ranks_.end() && it->second < best_rank) {
                best_rank = it->second;
                best_a = word[i];
                best_b = word[i + 1];
            }
        }
        if (best_rank == std::numeric_limits<std::int32_t>::max()) break;

        std::vector<std::string> next;
        next.reserve(word.size());
        std::size_t i = 0;
        while (i < word.size()) {
            if (i + 1 < word.size() && word[i] == best_a && word[i + 1] == best_b) {
                next.push_back(best_a + best_b);
                i += 2;
            } else {
                next.push_back(word[i]);
                ++i;
            }
        }
        word.swap(next);
    }

    std::string out;
    for (std::size_t i = 0; i < word.size(); ++i) {
        if (i > 0) out.push_back(' ');
        out.append(word[i]);
    }
    return out;
}

std::array<std::int32_t, ClipBpeTokenizer::kSeqLen> ClipBpeTokenizer::encode(std::string_view text) const {
    std::array<std::int32_t, kSeqLen> ids{};
    ids.fill(eot_id_);
    if (!loaded_) return ids;

    std::vector<std::int32_t> tokens;
    tokens.reserve(kSeqLen + 4);
    tokens.push_back(sot_id_);

    for (const auto& piece : regex_tokenize(text)) {
        std::string encoded;
        encoded.reserve(piece.size() * 2);
        for (unsigned char b : piece) {
            encoded.append(byte_encoder_[b]);
        }
        const std::string merged = bpe(encoded);
        std::size_t start = 0;
        while (start < merged.size()) {
            const auto sp = merged.find(' ', start);
            const std::string tok = merged.substr(start, sp == std::string::npos ? std::string::npos : sp - start);
            const auto it = vocab_.find(tok);
            if (it != vocab_.end()) tokens.push_back(it->second);
            if (sp == std::string::npos) break;
            start = sp + 1;
        }
    }
    tokens.push_back(eot_id_);

    if (tokens.size() > kSeqLen) {
        for (std::size_t i = 0; i < kSeqLen - 1; ++i) ids[i] = tokens[i];
        ids[kSeqLen - 1] = eot_id_;
    } else {
        for (std::size_t i = 0; i < tokens.size(); ++i) ids[i] = tokens[i];
    }
    return ids;
}

}  // namespace ev
