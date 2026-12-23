cmake_minimum_required(VERSION 3.16)
project(EdgeVisionRK LANGUAGES CXX)

option(EV_ENABLE_ASAN "Enable AddressSanitizer" OFF)
option(EV_ENABLE_TSAN "Enable ThreadSanitizer" OFF)
option(EV_BUILD_TESTS "Build unit tests" ON)
option(EV_BUILD_CAPTURE "Build V4L2 capture module (Linux)" ON)
option(EV_BUILD_RK3588 "Build RK3588 RGA + RKNN modules" OFF)
option(EV_BUILD_IPC "Build the Rockchip MPP H.264 and RTSP camera" OFF)
option(EV_BUILD_RKLLM "Build isolated RKLLM runtime modules" OFF)
option(EV_ENABLE_NEON "Enable ARMv8.2 NEON FP16/DotProd optimizations on aarch64" ON)
set(EV_RKNN_ROOT "" CACHE PATH "Optional isolated RKNN runtime root (lib/librknnrt.so and include/rknn_api.h)")
set(EV_RKLLM_ROOT "" CACHE PATH "Optional isolated RKLLM runtime root (lib/librkllmrt.so and include/rkllm.h)")

set(THREADS_PREFER_PTHREAD_FLAG ON)
find_package(Threads REQUIRED)

add_library(ev_build_options INTERFACE)
if(MSVC)
    target_compile_options(ev_build_options INTERFACE /W4)
elseif(CMAKE_CXX_COMPILER_ID MATCHES "^(GNU|Clang|AppleClang)$")
    target_compile_options(ev_build_options INTERFACE -Wall -Wextra)
endif()

if(EV_ENABLE_ASAN AND EV_ENABLE_TSAN)
    message(FATAL_ERROR "Build AddressSanitizer and ThreadSanitizer in separate directories")
endif()
if(EV_ENABLE_ASAN OR EV_ENABLE_TSAN)
    if(MSVC OR NOT CMAKE_CXX_COMPILER_ID MATCHES "^(GNU|Clang|AppleClang)$")
        message(FATAL_ERROR "Sanitizer builds require GCC or Clang with GNU-style options")
    endif()
    set(ev_sanitizer address)
    if(EV_ENABLE_TSAN)
        set(ev_sanitizer thread)
    endif()
    target_compile_options(ev_build_options INTERFACE "-fsanitize=${ev_sanitizer}" -fno-omit-frame-pointer)
    target_link_options(ev_build_options INTERFACE "-fsanitize=${ev_sanitizer}")
endif()

add_library(ev_common STATIC src/common/logger.cpp src/common/thread_scheduling.cpp)
target_include_directories(ev_common PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
target_link_libraries(ev_common PUBLIC ev_build_options Threads::Threads)

add_executable(edge_vision)
target_link_libraries(edge_vision PRIVATE ev_common)

add_library(ev_postprocess STATIC src/inference/yolo_postprocess.cpp)
target_include_directories(ev_postprocess PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
target_link_libraries(ev_postprocess PUBLIC ev_build_options)

add_library(ev_kernels STATIC
    src/kernels/neon_postprocess.cpp
    src/kernels/mask_gemm.cpp
    src/kernels/opencl_mask_gemm.cpp
    src/kernels/vector_index.cpp
)
target_include_directories(ev_kernels PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
target_link_libraries(ev_kernels PUBLIC ev_build_options ${CMAKE_DL_LIBS})
if(EV_ENABLE_NEON AND CMAKE_SYSTEM_PROCESSOR MATCHES "^(aarch64|arm64|ARM64)$")
    if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
        target_compile_options(ev_kernels PUBLIC -march=armv8.2-a+fp16+dotprod)
        target_compile_options(ev_postprocess PUBLIC -march=armv8.2-a+fp16+dotprod)
    endif()
endif()

add_library(ev_npu_pool STATIC src/inference/npu_pool.cpp src/inference/reorder_buffer.cpp)
target_link_libraries(ev_npu_pool PUBLIC ev_common)

add_library(ev_tracking STATIC src/tracking/byte_tracker.cpp)
target_include_directories(ev_tracking PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
target_link_libraries(ev_tracking PUBLIC ev_build_options)

set(ev_targets ev_common edge_vision ev_postprocess ev_kernels ev_npu_pool ev_tracking)
if(UNIX)
    add_library(ev_mqtt STATIC src/output/mqtt_client.cpp src/output/mqtt_reporter.cpp)
    target_include_directories(ev_mqtt PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
    target_link_libraries(ev_mqtt PUBLIC ev_common)
    add_library(ev_dmabuf_ipc STATIC src/ipc/dmabuf_ipc.cpp)
    target_include_directories(ev_dmabuf_ipc PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
    target_link_libraries(ev_dmabuf_ipc PUBLIC ev_common)
    add_library(ev_probe_lib STATIC src/probe/flight_recorder.cpp src/probe/soc_probe.cpp)
    target_include_directories(ev_probe_lib PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
    target_link_libraries(ev_probe_lib PUBLIC ev_common rt)
    add_executable(ev_probe src/probe/ev_probe_main.cpp)
    target_link_libraries(ev_probe PRIVATE ev_probe_lib)
    add_library(ev_gateway_core STATIC
        src/gateway/event_engine.cpp
        src/gateway/frame_lease_pool.cpp
        src/gateway/event_dispatcher.cpp
        src/gateway/gateway_config.cpp
        src/gateway/clip_bpe_tokenizer.cpp
    )
    target_include_directories(ev_gateway_core PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src")
    target_link_libraries(ev_gateway_core PUBLIC ev_common ev_tracking ev_dmabuf_ipc ev_probe_lib)
    list(APPEND ev_targets ev_mqtt ev_dmabuf_ipc ev_probe_lib ev_probe ev_gateway_core)
endif()
if(EV_BUILD_TESTS OR (EV_BUILD_IPC AND EV_BUILD_RK3588))
    add_library(ev_osd STATIC src/output/osd_drawer.cpp)
    target_link_libraries(ev_osd PUBLIC ev_common)
    list(APPEND ev_targets ev_osd)
endif()
# 采集库使用 Linux V4L2 接口。演示程序链接采集库来装配生产者和消费者。
if(EV_BUILD_CAPTURE AND CMAKE_SYSTEM_NAME STREQUAL "Linux")
    add_library(ev_capture STATIC src/capture/v4l2_camera.cpp)
    target_link_libraries(ev_capture PUBLIC ev_common)

    add_executable(ev_capture_demo src/capture/capture_demo.cpp)
    target_link_libraries(ev_capture_demo PRIVATE ev_capture)
    list(APPEND ev_targets ev_capture ev_capture_demo)
endif()

if(EV_BUILD_RK3588)
    if(NOT CMAKE_SYSTEM_NAME STREQUAL "Linux")
        message(FATAL_ERROR "EV_BUILD_RK3588 requires Linux")
    endif()
    find_path(RGA_INCLUDE_DIR NAMES im2d.h PATH_SUFFIXES rga)
    find_library(RGA_LIBRARY NAMES rga)
    if(EV_RKNN_ROOT)
        set(RKNN_INCLUDE_DIR "${EV_RKNN_ROOT}/include" CACHE PATH "Directory with rknn_api.h" FORCE)
        set(RKNN_LIBRARY "${EV_RKNN_ROOT}/lib/librknnrt.so" CACHE FILEPATH "Path to librknnrt.so" FORCE)
    else()
        find_library(RKNN_LIBRARY NAMES rknnrt)
        set(RKNN_INCLUDE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/rknn/include"
            CACHE PATH "Directory with the runtime-matched rknn_api.h")
    endif()
    if(NOT RGA_INCLUDE_DIR OR NOT RGA_LIBRARY OR NOT RKNN_LIBRARY OR
       NOT EXISTS "${RKNN_INCLUDE_DIR}/rknn_api.h")
        message(FATAL_ERROR "EV_BUILD_RK3588 requires librga (with im2d headers) and librknnrt (with rknn_api.h)")
    endif()
    find_package(OpenCV REQUIRED COMPONENTS core imgproc imgcodecs)

    add_library(ev_preprocess STATIC src/preprocess/rga_processor.cpp)
    target_include_directories(ev_preprocess SYSTEM PRIVATE "${RGA_INCLUDE_DIR}")
    target_link_libraries(ev_preprocess PUBLIC ev_common PRIVATE "${RGA_LIBRARY}")

    add_library(ev_inference STATIC
        src/inference/rknn_detector.cpp
        src/inference/rknn_segmenter.cpp
        src/inference/rknn_clip.cpp
        src/inference/npu_pool_rknn.cpp
    )
    target_include_directories(ev_inference SYSTEM PRIVATE "${RKNN_INCLUDE_DIR}")
    target_link_libraries(ev_inference PUBLIC ev_postprocess ev_kernels ev_npu_pool PRIVATE ev_preprocess "${RKNN_LIBRARY}")

    add_executable(ev_infer_demo src/inference/infer_demo.cpp)
    target_include_directories(ev_infer_demo SYSTEM PRIVATE ${OpenCV_INCLUDE_DIRS})
    target_link_libraries(ev_infer_demo PRIVATE ev_preprocess ev_inference ${OpenCV_LIBS})
    add_executable(ev_eval src/inference/eval_main.cpp)
    target_include_directories(ev_eval SYSTEM PRIVATE ${OpenCV_INCLUDE_DIRS})
    target_link_libraries(ev_eval PRIVATE ev_preprocess ev_inference ${OpenCV_LIBS})
    add_executable(ev_seg_bench src/inference/seg_bench_main.cpp)
    target_include_directories(ev_seg_bench SYSTEM PRIVATE ${OpenCV_INCLUDE_DIRS} "${RKNN_INCLUDE_DIR}")
    target_link_libraries(ev_seg_bench PRIVATE ev_preprocess ev_inference ${OpenCV_LIBS})
    add_executable(ev_clip_bench src/inference/clip_bench_main.cpp)
    target_include_directories(ev_clip_bench SYSTEM PRIVATE ${OpenCV_INCLUDE_DIRS} "${RKNN_INCLUDE_DIR}")
    target_link_libraries(ev_clip_bench PRIVATE ev_inference ${OpenCV_LIBS})
    if(EV_RKNN_ROOT)
        set_target_properties(ev_infer_demo ev_eval ev_seg_bench ev_clip_bench edge_vision PROPERTIES
            BUILD_RPATH "${EV_RKNN_ROOT}/lib"
            INSTALL_RPATH "${EV_RKNN_ROOT}/lib"
        )
    endif()
    list(APPEND ev_targets ev_preprocess ev_inference ev_infer_demo ev_eval ev_seg_bench ev_clip_bench)
endif()

if(EV_BUILD_IPC)
    if(NOT TARGET ev_capture)
        message(FATAL_ERROR "EV_BUILD_IPC requires Linux and EV_BUILD_CAPTURE")
    endif()
    find_package(PkgConfig REQUIRED)
    pkg_check_modules(AVFORMAT REQUIRED IMPORTED_TARGET libavformat)
    pkg_check_modules(AVUTIL REQUIRED IMPORTED_TARGET libavutil)
    pkg_check_modules(AVCODEC REQUIRED IMPORTED_TARGET libavcodec)
    find_path(MPP_INCLUDE_DIR NAMES rk_mpi.h PATH_SUFFIXES rockchip mpp)
    find_library(MPP_LIBRARY NAMES rockchip_mpp)
    if(NOT MPP_INCLUDE_DIR OR NOT MPP_LIBRARY OR NOT EXISTS "${MPP_INCLUDE_DIR}/rk_venc_cfg.h")
        message(FATAL_ERROR "EV_BUILD_IPC requires Rockchip MPP headers and librockchip_mpp")
    endif()

    add_library(ev_encoder STATIC src/codec/mpp_encoder.cpp)
    target_include_directories(ev_encoder SYSTEM PRIVATE "${MPP_INCLUDE_DIR}")
    target_link_libraries(ev_encoder PUBLIC ev_common PRIVATE "${MPP_LIBRARY}")

    add_library(ev_rtsp_publisher STATIC src/stream/rtsp_publisher.cpp)
    target_link_libraries(ev_rtsp_publisher PUBLIC ev_common PRIVATE PkgConfig::AVFORMAT PkgConfig::AVUTIL)

    add_library(ev_decoder STATIC src/codec/mpp_decoder.cpp)
    target_include_directories(ev_decoder SYSTEM PRIVATE "${MPP_INCLUDE_DIR}")
    target_link_libraries(ev_decoder PUBLIC ev_common PRIVATE "${MPP_LIBRARY}")

    add_library(ev_rtsp_source STATIC src/stream/rtsp_source.cpp)
    target_link_libraries(ev_rtsp_source PUBLIC ev_common
        PRIVATE PkgConfig::AVFORMAT PkgConfig::AVUTIL PkgConfig::AVCODEC)

    add_executable(ev_ipc src/ipc/ipc_main.cpp)
    target_link_libraries(ev_ipc PRIVATE ev_capture ev_encoder ev_rtsp_publisher)
    list(APPEND ev_targets ev_encoder ev_rtsp_publisher ev_decoder ev_rtsp_source ev_ipc)
endif()

if(EV_BUILD_RKLLM)
    if(NOT CMAKE_SYSTEM_NAME STREQUAL "Linux")
        message(FATAL_ERROR "EV_BUILD_RKLLM requires Linux")
    endif()
    if(EV_RKLLM_ROOT)
        set(RKLLM_INCLUDE_DIR "${EV_RKLLM_ROOT}/include" CACHE PATH "Directory with rkllm.h" FORCE)
        set(RKLLM_LIBRARY "${EV_RKLLM_ROOT}/lib/librkllmrt.so" CACHE FILEPATH "Path to librkllmrt.so" FORCE)
    else()
        find_library(RKLLM_LIBRARY NAMES rkllmrt)
        set(RKLLM_INCLUDE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/third_party/rkllm/include"
            CACHE PATH "Directory with rkllm.h")
    endif()
    if(NOT RKLLM_LIBRARY OR NOT EXISTS "${RKLLM_INCLUDE_DIR}/rkllm.h")
        message(FATAL_ERROR "EV_BUILD_RKLLM requires librkllmrt.so and rkllm.h (set EV_RKLLM_ROOT)")
    endif()
    add_library(ev_rkllm STATIC src/inference/rkllm_runner.cpp)
    target_include_directories(ev_rkllm PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}/src" SYSTEM PRIVATE "${RKLLM_INCLUDE_DIR}")
    target_link_libraries(ev_rkllm PUBLIC ev_common "${RKLLM_LIBRARY}")

    add_executable(ev_llm_bench src/inference/rkllm_bench_main.cpp)
    target_include_directories(ev_llm_bench SYSTEM PRIVATE "${RKLLM_INCLUDE_DIR}")
    target_link_libraries(ev_llm_bench PRIVATE ev_rkllm)
    if(EV_RKLLM_ROOT)
        set_target_properties(ev_llm_bench PROPERTIES
            BUILD_RPATH "${EV_RKLLM_ROOT}/lib"
            INSTALL_RPATH "${EV_RKLLM_ROOT}/lib"
        )
    endif()
    list(APPEND ev_targets ev_rkllm ev_llm_bench)
endif()

if(EV_BUILD_RK3588 AND EV_BUILD_IPC)
    target_sources(edge_vision PRIVATE src/pipeline/stream_main.cpp src/pipeline/stream_options.cpp)
    target_link_libraries(edge_vision PRIVATE ev_decoder ev_rtsp_source ev_inference ev_preprocess
        ev_osd ev_encoder ev_rtsp_publisher ev_tracking ev_mqtt)
    add_executable(ev_replay_bench src/pipeline/replay_bench_main.cpp)
    target_link_libraries(ev_replay_bench PRIVATE ev_decoder ev_inference ev_preprocess)
    add_executable(ev_ipc_bench src/ipc/dmabuf_ipc_bench_main.cpp)
    target_include_directories(ev_ipc_bench SYSTEM PRIVATE ${OpenCV_INCLUDE_DIRS} "${MPP_INCLUDE_DIR}")
    target_link_libraries(ev_ipc_bench PRIVATE ev_decoder ev_dmabuf_ipc "${MPP_LIBRARY}" ${OpenCV_LIBS} rt)
    if(EV_RKNN_ROOT)
        set_target_properties(ev_replay_bench PROPERTIES
            BUILD_RPATH "${EV_RKNN_ROOT}/lib"
            INSTALL_RPATH "${EV_RKNN_ROOT}/lib"
        )
    endif()
    if(EV_BUILD_RKLLM AND TARGET ev_rkllm)
        target_compile_definitions(edge_vision PRIVATE EV_HAS_MULTIMODAL_GATEWAY=1)
        target_sources(edge_vision PRIVATE
            src/gateway/event_store.cpp
            src/gateway/multimodal_worker.cpp
            src/gateway/gateway_runner.cpp
        )
        target_include_directories(edge_vision SYSTEM PRIVATE ${OpenCV_INCLUDE_DIRS} "${RKLLM_INCLUDE_DIR}")
        target_link_libraries(edge_vision PRIVATE ev_gateway_core ev_rkllm ev_probe_lib ${OpenCV_LIBS} rt)
        set_target_properties(edge_vision PROPERTIES
            BUILD_RPATH "${EV_RKNN_ROOT}/lib;${EV_RKLLM_ROOT}/lib"
            INSTALL_RPATH "${EV_RKNN_ROOT}/lib;${EV_RKLLM_ROOT}/lib"
        )
        add_executable(ev_qos_bench src/pipeline/qos_bench_main.cpp)
        target_include_directories(ev_qos_bench SYSTEM PRIVATE "${RKLLM_INCLUDE_DIR}")
        target_link_libraries(ev_qos_bench PRIVATE ev_decoder ev_inference ev_preprocess ev_rkllm ev_probe_lib)
        set_target_properties(ev_qos_bench PROPERTIES
            BUILD_RPATH "${EV_RKNN_ROOT}/lib;${EV_RKLLM_ROOT}/lib"
            INSTALL_RPATH "${EV_RKNN_ROOT}/lib;${EV_RKLLM_ROOT}/lib"
        )
        list(APPEND ev_targets ev_qos_bench)
    endif()
    list(APPEND ev_targets ev_replay_bench ev_ipc_bench)
else()
    target_sources(edge_vision PRIVATE src/main.cpp)
endif()

if(EV_BUILD_TESTS)
    enable_testing()
    add_executable(test_common tests/test_common.cpp)
    target_link_libraries(test_common PRIVATE ev_common)
    add_test(NAME common COMMAND test_common)
    add_executable(test_stream_tuning tests/test_stream_tuning.cpp src/pipeline/stream_options.cpp)
    target_link_libraries(test_stream_tuning PRIVATE ev_common)
    add_test(NAME stream_tuning COMMAND test_stream_tuning)
    list(APPEND ev_targets test_stream_tuning)
    # 队列测试只依赖公共模块，可以脱离摄像头运行。
    add_executable(test_queue tests/test_queue.cpp)
    target_link_libraries(test_queue PRIVATE ev_common)
    add_test(NAME queue COMMAND test_queue)
    set_tests_properties(queue PROPERTIES TIMEOUT 30)
    add_executable(test_postprocess tests/test_postprocess.cpp)
    target_link_libraries(test_postprocess PRIVATE ev_postprocess)
    add_test(NAME postprocess COMMAND test_postprocess)
    add_executable(test_neon_postprocess tests/test_neon_postprocess.cpp)
    target_link_libraries(test_neon_postprocess PRIVATE ev_postprocess ev_kernels)
    add_test(NAME neon_postprocess COMMAND test_neon_postprocess)
    add_executable(test_mask_kernels tests/test_mask_kernels.cpp)
    target_link_libraries(test_mask_kernels PRIVATE ev_kernels)
    add_test(NAME mask_kernels COMMAND test_mask_kernels)
    add_executable(test_vector_index tests/test_vector_index.cpp)
    target_link_libraries(test_vector_index PRIVATE ev_kernels Threads::Threads)
    add_test(NAME vector_index COMMAND test_vector_index)
    list(APPEND ev_targets test_neon_postprocess test_mask_kernels test_vector_index)
    add_executable(test_reorder tests/test_reorder.cpp)
    target_link_libraries(test_reorder PRIVATE ev_npu_pool)
    add_test(NAME reorder COMMAND test_reorder)
    add_executable(test_npu_pool tests/test_npu_pool.cpp)
    target_link_libraries(test_npu_pool PRIVATE ev_npu_pool)
    add_test(NAME npu_pool COMMAND test_npu_pool)
    set_tests_properties(reorder npu_pool PROPERTIES TIMEOUT 30)
    add_executable(test_h264 tests/test_h264.cpp)
    target_link_libraries(test_h264 PRIVATE ev_common)
    add_test(NAME h264 COMMAND test_h264)
    add_executable(test_osd tests/test_osd.cpp)
    target_link_libraries(test_osd PRIVATE ev_osd)
    add_test(NAME osd COMMAND test_osd)
    add_executable(test_tracker tests/test_tracker.cpp)
    target_link_libraries(test_tracker PRIVATE ev_tracking)
    add_test(NAME tracker COMMAND test_tracker)
    add_executable(test_gateway tests/test_gateway.cpp)
    target_link_libraries(test_gateway PRIVATE ev_npu_pool)
    add_test(NAME gateway COMMAND test_gateway)
    set_tests_properties(gateway PROPERTIES TIMEOUT 30)
    if(TARGET ev_mqtt)
        add_executable(test_mqtt tests/test_mqtt.cpp)
        target_link_libraries(test_mqtt PRIVATE ev_mqtt)
        add_test(NAME mqtt COMMAND test_mqtt)
        set_tests_properties(mqtt PROPERTIES TIMEOUT 30)
        list(APPEND ev_targets test_mqtt)
    endif()
    if(TARGET ev_dmabuf_ipc)
        add_executable(test_dmabuf_ipc tests/test_dmabuf_ipc.cpp)
        target_link_libraries(test_dmabuf_ipc PRIVATE ev_dmabuf_ipc)
        add_test(NAME dmabuf_ipc COMMAND test_dmabuf_ipc)
        set_tests_properties(dmabuf_ipc PROPERTIES TIMEOUT 30)
        list(APPEND ev_targets test_dmabuf_ipc)
    endif()
    if(TARGET ev_probe_lib)
        add_executable(test_probe_ring tests/test_probe_ring.cpp)
        target_link_libraries(test_probe_ring PRIVATE ev_probe_lib Threads::Threads)
        add_test(NAME probe_ring COMMAND test_probe_ring)
        set_tests_properties(probe_ring PROPERTIES TIMEOUT 30)
        list(APPEND ev_targets test_probe_ring)
    endif()
    if(TARGET ev_gateway_core)
        add_executable(test_event_engine tests/test_event_engine.cpp)
        target_link_libraries(test_event_engine PRIVATE ev_gateway_core)
        add_test(NAME event_engine COMMAND test_event_engine)
        set_tests_properties(event_engine PROPERTIES TIMEOUT 30)

        add_executable(test_frame_lease_pool tests/test_frame_lease_pool.cpp)
        target_link_libraries(test_frame_lease_pool PRIVATE ev_gateway_core Threads::Threads)
        add_test(NAME frame_lease_pool COMMAND test_frame_lease_pool)
        set_tests_properties(frame_lease_pool PROPERTIES TIMEOUT 30)

        add_executable(test_event_dispatcher tests/test_event_dispatcher.cpp)
        target_link_libraries(test_event_dispatcher PRIVATE ev_gateway_core Threads::Threads)
        add_test(NAME event_dispatcher COMMAND test_event_dispatcher)
        set_tests_properties(event_dispatcher PROPERTIES TIMEOUT 30)

        list(APPEND ev_targets test_event_engine test_frame_lease_pool test_event_dispatcher)
    endif()
    list(APPEND ev_targets test_common test_queue test_postprocess test_reorder test_npu_pool test_h264 test_osd
        test_tracker test_gateway)
endif()

set_target_properties(${ev_targets} PROPERTIES
    CXX_STANDARD 17
    CXX_STANDARD_REQUIRED YES
    CXX_EXTENSIONS NO
)
