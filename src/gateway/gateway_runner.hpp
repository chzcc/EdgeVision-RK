#pragma once

#include <string>

namespace ev {

// Runs the M12 event-driven multimodal gateway configured by a YAML file.
// Returns process exit code (0 on clean shutdown).
int run_gateway_from_config(const std::string& config_path);

}  // namespace ev
