// Harness entry point: translate ops to the service, nothing else.
#include "harness_api.h"

#include <memory>
#include <stdexcept>
#include <string>

#include "reservation_service.h"

namespace {

std::unique_ptr<ReservationService> service = std::make_unique<ReservationService>();

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    service = std::make_unique<ReservationService>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "load_state") return service->load_state(args);
  if (op == "audit_state") return service->audit();
  if (op == "repair") return service->repair(args);
  if (op == "reserve") return service->reserve(args);
  if (op == "advance_clock") return service->advance_clock(args);
  if (op == "_state") return service->snapshot();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
