// Harness entry point: translate ops to the service, nothing else.
#include "harness_api.h"

#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include "feature_flag_service.h"

namespace {

std::unique_ptr<FeatureFlagService> service = std::make_unique<FeatureFlagService>();

std::unordered_map<std::string, std::string> to_map(const lab::Json& value) {
  std::unordered_map<std::string, std::string> out;
  if (!value.is_obj()) return out;
  for (const auto& field : value.fields) {
    if (field.second.is_null()) continue;
    out[field.first] = field.second.as_str();
  }
  return out;
}

std::vector<FeatureFlagService::Rule> to_rules(const lab::Json& raw) {
  std::vector<FeatureFlagService::Rule> rules;
  if (!raw.is_arr()) return rules;
  for (const auto& item : raw.items) {
    FeatureFlagService::Rule rule;
    rule.attribute = item.get_str("attribute", "");
    rule.op = item.get_str("operator", "in");
    rule.result = item.get_str("result", "on");
    for (const auto& value : item["values"].items) rule.values.push_back(value.as_str());
    rules.push_back(std::move(rule));
  }
  return rules;
}

lab::Json decision_json(const FeatureFlagService::Decision& decision) {
  lab::Json out = lab::Json::object();
  out.set("on", lab::Json(decision.on));
  out.set("bucket", lab::Json(static_cast<long long>(decision.bucket)));
  out.set("reason", lab::Json(decision.reason));
  return out;
}

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    service = std::make_unique<FeatureFlagService>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "create_flag") {
    service->create_flag(args.get_str("key"), args.get_int("rolloutPercent", 0), to_rules(args["rules"]));
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "update_rollout") {
    service->update_rollout(args.get_str("key"), args.get_int("rolloutPercent", 0));
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "assign") {
    return decision_json(service->assign(args.get_str("userId"), args.get_str("flagKey"), to_map(args["attributes"])));
  }

  if (op == "_audit") return service->audit();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
