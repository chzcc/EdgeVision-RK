#pragma once

namespace ev {

enum class ThreadRole { Ingest, Mqtt, Inference, ChannelOutput };

struct ThreadScheduling {
    bool pin_a76 = false;
    int rt_priority = 0;
};

constexpr bool hot_thread(ThreadRole role) {
    return role == ThreadRole::Inference || role == ThreadRole::ChannelOutput;
}

constexpr unsigned affinity_mask(ThreadRole role, long online_cpus) {
    if (online_cpus < 8) return 0;
    return hot_thread(role) ? 0xf0 : 0x0f;
}

enum class RealtimeResult { NotRequested, Fifo, Other, Failed };

RealtimeResult configure_current_thread(ThreadRole role, ThreadScheduling options);

}  // namespace ev
