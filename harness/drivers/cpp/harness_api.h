// Interface between the harness driver and your solution.
//
// Your adapter.cpp must include this header and define:
//     lab::Json dispatch(const std::string& op, const lab::Json& args);
#pragma once

#include "json.hpp"

namespace lab {
Json dispatch(const std::string& op, const Json& args);
}
