#include "common/thread_scheduling.hpp"

#if defined(__linux__)
#include "common/logger.hpp"

#include <cerrno>
#include <pthread.h>
#include <unistd.h>
#endif

namespace ev {

RealtimeResult configure_current_thread(ThreadRole role, ThreadScheduling options) {
#if defined(__linux__)
    const char* name = nullptr;
    switch (role) {
    case ThreadRole::Ingest: name = "ev-ingest"; break;
    case ThreadRole::Mqtt: name = "ev-mqtt"; break;
    case ThreadRole::Inference: name = "ev-npu"; break;
    case ThreadRole::ChannelOutput: name = "ev-output"; break;
    }
    const auto thread = pthread_self();
    pthread_setname_np(thread, name);
    if (options.pin_a76) {
        const long online = sysconf(_SC_NPROCESSORS_ONLN);
        const unsigned mask = affinity_mask(role, online);
        if (mask == 0) {
            EV_LOG_WARN(name, " affinity skipped: needs 8 online CPUs, found ", online);
        } else {
            cpu_set_t cpus;
            CPU_ZERO(&cpus);
            for (unsigned cpu = 0; cpu < 8; ++cpu) {
                if (mask & (1u << cpu)) CPU_SET(cpu, &cpus);
            }
            const int error = pthread_setaffinity_np(thread, sizeof(cpus), &cpus);
            if (error) EV_LOG_WARN(name, " pthread_setaffinity_np failed: error=", error);
        }
    }
    if (options.rt_priority && hot_thread(role)) {
        sched_param param{};
        param.sched_priority = options.rt_priority;
        const int error = pthread_setschedparam(thread, SCHED_FIFO, &param);
        if (!error) return RealtimeResult::Fifo;
        if (error == EPERM) {
            EV_LOG_WARN(name, " SCHED_FIFO denied (EPERM); falling back to SCHED_OTHER");
            param.sched_priority = 0;
            const int fallback = pthread_setschedparam(thread, SCHED_OTHER, &param);
            if (!fallback) return RealtimeResult::Other;
            EV_LOG_WARN(name, " SCHED_OTHER fallback failed: error=", fallback);
        } else {
            EV_LOG_WARN(name, " pthread_setschedparam(SCHED_FIFO) failed: error=", error);
        }
        return RealtimeResult::Failed;
    }
#else
    (void)role;
    (void)options;
#endif
    return RealtimeResult::NotRequested;
}

}  // namespace ev
