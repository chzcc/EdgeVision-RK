#include "pipeline/stream_options.hpp"

#if defined(__linux__)
#include <pthread.h>
#include <sys/resource.h>
#include <unistd.h>
#endif

#include <initializer_list>
#include <iostream>
#include <stdexcept>
#include <thread>

namespace {

void require(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

ev::StreamOptions parse(std::initializer_list<const char*> argv) {
    return ev::parse_stream_options(static_cast<int>(argv.size()), argv.begin());
}

void test_options() {
    const auto legacy = parse({"edge_vision", "--src", "rtsp://camera/cam", "--model", "model",
                              "--pool", "1", "--out", "rtsp://local/ev", "--frames", "10"});
    require(!legacy.multi && !legacy.tracking && legacy.channels.size() == 1 &&
            legacy.workers == 1 && legacy.frames == 10, "legacy single-channel arguments");
    require(!legacy.scheduling.pin_a76 && legacy.scheduling.rt_priority == 0, "default scheduling");

    const auto multi = parse({"edge_vision", "--pin-a76", "--model", "model", "--channel",
                              "1,rtsp://camera/cam,rtsp://local/ev1", "--mqtt", "127.0.0.1:1883",
                              "--pool", "3", "--rt-prio", "99", "--channel",
                              "2,rtsp://camera/sim,rtsp://local/ev2"});
    require(multi.multi && multi.tracking && multi.channels.size() == 2 &&
            multi.channels[1].id == 2 && multi.workers == 3 && multi.mqtt.connection.port == 1883,
            "multi-channel arguments");
    require(multi.scheduling.pin_a76 && multi.scheduling.rt_priority == 99, "combined tuning options");

    const auto rt_only = parse({"edge_vision", "--src", "rtsp://camera/cam", "--out", "rtsp://local/ev",
                               "--rt-prio", "1", "--model", "model"});
    require(!rt_only.scheduling.pin_a76 && rt_only.scheduling.rt_priority == 1, "FIFO without affinity");
    for (const auto* priority : {"0", "100", "-1", "3x", ""}) {
        try {
            parse({"edge_vision", "--src", "rtsp://camera/cam", "--out", "rtsp://local/ev",
                   "--model", "model", "--rt-prio", priority});
        } catch (const std::invalid_argument&) {
            continue;
        }
        throw std::runtime_error("invalid real-time priority accepted");
    }
    try {
        parse({"edge_vision", "--src", "rtsp://camera/cam", "--out", "rtsp://local/ev",
               "--model", "model", "--rt-prio"});
    } catch (const std::invalid_argument&) {
        return;
    }
    throw std::runtime_error("missing real-time priority accepted");
}

void test_roles() {
    using ev::ThreadRole;
    require(ev::affinity_mask(ThreadRole::Ingest, 8) == 0x0f, "ingest uses little cores");
    require(ev::affinity_mask(ThreadRole::Mqtt, 8) == 0x0f, "MQTT uses little cores");
    require(ev::affinity_mask(ThreadRole::Inference, 8) == 0xf0, "inference uses big cores");
    require(ev::affinity_mask(ThreadRole::ChannelOutput, 8) == 0xf0, "output uses big cores");
    require(ev::affinity_mask(ThreadRole::Inference, 4) == 0, "skip four-core host");
    require(ev::affinity_mask(ThreadRole::Ingest, -1) == 0, "skip unknown topology");
}

void test_realtime() {
    using ev::RealtimeResult;
    using ev::ThreadRole;
    require(ev::configure_current_thread(ThreadRole::Mqtt, {false, 20}) == RealtimeResult::NotRequested,
            "no FIFO attempt on MQTT");
#if defined(__linux__)
    constexpr int priority = 20;
    RealtimeResult result = RealtimeResult::Failed;
    int policy = -1;
    int status = -1;
    sched_param param{};
    std::thread worker([&] {
        result = ev::configure_current_thread(ThreadRole::Inference, {false, priority});
        status = pthread_getschedparam(pthread_self(), &policy, &param);
    });
    worker.join();
    require(status == 0, "read effective scheduling");
    if (result == RealtimeResult::Fifo) {
        require(policy == SCHED_FIFO && param.sched_priority == priority, "effective FIFO priority");
        std::cout << "SCHED_FIFO applied (privileged environment)\n";
    } else {
        require(result == RealtimeResult::Other && policy == SCHED_OTHER && param.sched_priority == 0,
                "EPERM graceful SCHED_OTHER fallback");
        std::cout << "SCHED_OTHER fallback verified, uid=" << geteuid() << '\n';
    }
#endif
}

}  // namespace

int main() {
    try {
        test_options();
        test_roles();
        test_realtime();
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
    return 0;
}
