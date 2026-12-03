#pragma once

#include <chrono>
#include <cstdint>
#include <memory>
#include <string>
#include <string_view>

namespace ev {

struct MqttClientConfig {
    std::string host;
    std::uint16_t port = 1883;
    std::string client_id = "edgevision";
    std::uint16_t keepalive_seconds = 15;
    std::chrono::milliseconds timeout{1500};
};

class MqttClient {
public:
    // Resolve the TCP endpoint once, before creating the I/O worker.
    explicit MqttClient(MqttClientConfig config);
    ~MqttClient();
    MqttClient(const MqttClient&) = delete;
    MqttClient& operator=(const MqttClient&) = delete;

    // One thread owns the connection. Call service() regularly while connected.
    bool connect();
    bool publish(std::string_view topic, std::string_view payload);
    bool service();
    void disconnect();

    // May be called from another thread. Interrupts pending socket I/O and
    // prevents reconnects. Immediately writable packets may still be drained.
    void stop();

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

}  // namespace ev
