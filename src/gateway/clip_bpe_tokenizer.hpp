#pragma once

#include <array>
#include <cstdint>
#include <string>
#include <string_view>
#include <unordered_map>

namespace ev {

// Pure C++17 CLIP byte-level BPE tokenizer matching scripts/prepare_clip_queries.py.
// Produces fixed-length token arrays compatible with ev::RknnClipText (kClipSeqLen = 20).
class ClipBpeTokenizer {
public:
    static constexpr std::size_t kSeqLen = 20;

    bool load(const std::string& vocab_json_path, const std::string& merges_txt_path);
    bool is_loaded() const noexcept { return loaded_; }
    std::array<std::int32_t, kSeqLen> encode(std::string_view text) const;

private:
    std::string bpe(const std::string& token) const;

    bool loaded_ = false;
    std::array<std::string, 256> byte_encoder_{};
    std::unordered_map<std::string, std::int32_t> vocab_;
    std::unordered_map<std::string, std::int32_t> bpe_ranks_;
    std::int32_t sot_id_ = 49406;
    std::int32_t eot_id_ = 49407;
};

}  // namespace ev
