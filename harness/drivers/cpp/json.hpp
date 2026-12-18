// MAANG Interview Lab - dependency-free JSON for the C++ harness.
//
// Values are a small tagged union: Null, Bool, Num, Str, Arr, Obj. Build the
// response you return from `dispatch` with the helpers below and the driver
// serialises it; read arguments through the getters.
#pragma once

#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace lab {

struct Json {
  enum class Type { Null, Bool, Num, Str, Arr, Obj };

  Type type = Type::Null;
  bool boolean = false;
  double number = 0.0;
  std::string text;
  std::vector<Json> items;
  std::vector<std::pair<std::string, Json>> fields;

  Json() = default;
  Json(std::nullptr_t) {}
  Json(bool v) : type(Type::Bool), boolean(v) {}
  Json(int v) : type(Type::Num), number(static_cast<double>(v)) {}
  Json(long v) : type(Type::Num), number(static_cast<double>(v)) {}
  Json(long long v) : type(Type::Num), number(static_cast<double>(v)) {}
  Json(unsigned v) : type(Type::Num), number(static_cast<double>(v)) {}
  Json(size_t v) : type(Type::Num), number(static_cast<double>(v)) {}
  Json(double v) : type(Type::Num), number(v) {}
  Json(const char* v) : type(Type::Str), text(v ? v : "") {}
  Json(std::string v) : type(Type::Str), text(std::move(v)) {}

  static Json array() {
    Json j;
    j.type = Type::Arr;
    return j;
  }
  static Json object() {
    Json j;
    j.type = Type::Obj;
    return j;
  }

  // ------------------------------------------------------------- builders
  Json& push(Json value) {
    type = Type::Arr;
    items.push_back(std::move(value));
    return *this;
  }
  Json& set(std::string key, Json value) {
    type = Type::Obj;
    for (auto& field : fields) {
      if (field.first == key) {
        field.second = std::move(value);
        return *this;
      }
    }
    fields.emplace_back(std::move(key), std::move(value));
    return *this;
  }

  // -------------------------------------------------------------- queries
  bool is_null() const { return type == Type::Null; }
  bool is_arr() const { return type == Type::Arr; }
  bool is_obj() const { return type == Type::Obj; }
  bool is_str() const { return type == Type::Str; }
  bool is_num() const { return type == Type::Num; }
  size_t size() const { return type == Type::Arr ? items.size() : fields.size(); }

  bool has(const std::string& key) const {
    if (type != Type::Obj) return false;
    for (const auto& field : fields)
      if (field.first == key) return true;
    return false;
  }

  const Json& operator[](const std::string& key) const {
    static const Json empty;
    if (type != Type::Obj) return empty;
    for (const auto& field : fields)
      if (field.first == key) return field.second;
    return empty;
  }
  Json& operator[](const std::string& key) {
    if (type != Type::Obj) {
      type = Type::Obj;
      fields.clear();
    }
    for (auto& field : fields)
      if (field.first == key) return field.second;
    fields.emplace_back(key, Json());
    return fields.back().second;
  }

  const Json& at(size_t index) const {
    static const Json empty;
    if (type != Type::Arr || index >= items.size()) return empty;
    return items[index];
  }

  // ------------------------------------------------------------- getters
  std::string as_str() const {
    if (type == Type::Str) return text;
    if (type == Type::Num) {
      char buf[64];
      std::snprintf(buf, sizeof(buf), "%lld", static_cast<long long>(number));
      return buf;
    }
    if (type == Type::Bool) return boolean ? "true" : "false";
    return "";
  }
  long long as_int() const {
    if (type == Type::Num) return static_cast<long long>(std::llround(number));
    if (type == Type::Str) return std::strtoll(text.c_str(), nullptr, 10);
    if (type == Type::Bool) return boolean ? 1 : 0;
    return 0;
  }
  double as_num() const {
    if (type == Type::Num) return number;
    if (type == Type::Str) return std::strtod(text.c_str(), nullptr);
    if (type == Type::Bool) return boolean ? 1.0 : 0.0;
    return 0.0;
  }
  bool as_bool() const {
    if (type == Type::Bool) return boolean;
    if (type == Type::Num) return number != 0.0;
    if (type == Type::Str) return text == "true";
    return false;
  }

  std::string get_str(const std::string& key) const {
    const Json& value = (*this)[key];
    if (value.is_null()) throw std::runtime_error("missing required field: " + key);
    return value.as_str();
  }
  std::string get_str(const std::string& key, const std::string& fallback) const {
    const Json& value = (*this)[key];
    return value.is_null() ? fallback : value.as_str();
  }
  long long get_int(const std::string& key, long long fallback = 0) const {
    const Json& value = (*this)[key];
    return value.is_null() ? fallback : value.as_int();
  }
  double get_num(const std::string& key, double fallback = 0.0) const {
    const Json& value = (*this)[key];
    return value.is_null() ? fallback : value.as_num();
  }
  bool get_bool(const std::string& key, bool fallback = false) const {
    const Json& value = (*this)[key];
    return value.is_null() ? fallback : value.as_bool();
  }
  std::vector<std::string> get_str_list(const std::string& key) const {
    std::vector<std::string> out;
    const Json& value = (*this)[key];
    if (value.is_arr())
      for (const auto& item : value.items) out.push_back(item.as_str());
    return out;
  }

  // ---------------------------------------------------------------- dump
  std::string dump() const {
    std::string out;
    write(out);
    return out;
  }

  void write(std::string& out) const {
    switch (type) {
      case Type::Null:
        out += "null";
        break;
      case Type::Bool:
        out += boolean ? "true" : "false";
        break;
      case Type::Num: {
        if (std::isnan(number) || std::isinf(number)) {
          out += "null";
        } else if (number == std::floor(number) && std::fabs(number) < 1e15) {
          out += std::to_string(static_cast<long long>(number));
        } else {
          char buf[64];
          std::snprintf(buf, sizeof(buf), "%.17g", number);
          out += buf;
        }
        break;
      }
      case Type::Str:
        write_string(out, text);
        break;
      case Type::Arr: {
        out += '[';
        for (size_t i = 0; i < items.size(); i++) {
          if (i) out += ',';
          items[i].write(out);
        }
        out += ']';
        break;
      }
      case Type::Obj: {
        out += '{';
        for (size_t i = 0; i < fields.size(); i++) {
          if (i) out += ',';
          write_string(out, fields[i].first);
          out += ':';
          fields[i].second.write(out);
        }
        out += '}';
        break;
      }
    }
  }

  static void write_string(std::string& out, const std::string& value) {
    out += '"';
    for (char c : value) {
      switch (c) {
        case '"': out += "\\\""; break;
        case '\\': out += "\\\\"; break;
        case '\n': out += "\\n"; break;
        case '\r': out += "\\r"; break;
        case '\t': out += "\\t"; break;
        default:
          if (static_cast<unsigned char>(c) < 0x20) {
            char buf[8];
            std::snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned char>(c));
            out += buf;
          } else {
            out += c;
          }
      }
    }
    out += '"';
  }

  // --------------------------------------------------------------- parse
  static Json parse(const std::string& source) {
    size_t pos = 0;
    Json value = parse_value(source, pos);
    return value;
  }

 private:
  static void skip_ws(const std::string& s, size_t& pos) {
    while (pos < s.size() && (s[pos] == ' ' || s[pos] == '\t' || s[pos] == '\n' || s[pos] == '\r')) pos++;
  }

  static Json parse_value(const std::string& s, size_t& pos) {
    skip_ws(s, pos);
    if (pos >= s.size()) throw std::runtime_error("unexpected end of JSON");
    char c = s[pos];
    if (c == '{') return parse_object(s, pos);
    if (c == '[') return parse_array(s, pos);
    if (c == '"') return Json(parse_string(s, pos));
    if (s.compare(pos, 4, "true") == 0) {
      pos += 4;
      return Json(true);
    }
    if (s.compare(pos, 5, "false") == 0) {
      pos += 5;
      return Json(false);
    }
    if (s.compare(pos, 4, "null") == 0) {
      pos += 4;
      return Json();
    }
    return parse_number(s, pos);
  }

  static Json parse_object(const std::string& s, size_t& pos) {
    Json obj = Json::object();
    pos++;  // {
    skip_ws(s, pos);
    if (pos < s.size() && s[pos] == '}') {
      pos++;
      return obj;
    }
    while (true) {
      skip_ws(s, pos);
      std::string key = parse_string(s, pos);
      skip_ws(s, pos);
      if (pos >= s.size() || s[pos] != ':') throw std::runtime_error("expected ':' in object");
      pos++;
      obj.fields.emplace_back(std::move(key), parse_value(s, pos));
      skip_ws(s, pos);
      if (pos >= s.size()) throw std::runtime_error("unterminated object");
      if (s[pos] == ',') {
        pos++;
        continue;
      }
      if (s[pos] == '}') {
        pos++;
        return obj;
      }
      throw std::runtime_error("expected ',' or '}' in object");
    }
  }

  static Json parse_array(const std::string& s, size_t& pos) {
    Json arr = Json::array();
    pos++;  // [
    skip_ws(s, pos);
    if (pos < s.size() && s[pos] == ']') {
      pos++;
      return arr;
    }
    while (true) {
      arr.items.push_back(parse_value(s, pos));
      skip_ws(s, pos);
      if (pos >= s.size()) throw std::runtime_error("unterminated array");
      if (s[pos] == ',') {
        pos++;
        continue;
      }
      if (s[pos] == ']') {
        pos++;
        return arr;
      }
      throw std::runtime_error("expected ',' or ']' in array");
    }
  }

  static std::string parse_string(const std::string& s, size_t& pos) {
    if (pos >= s.size() || s[pos] != '"') throw std::runtime_error("expected string");
    pos++;
    std::string out;
    while (pos < s.size()) {
      char c = s[pos++];
      if (c == '"') return out;
      if (c != '\\') {
        out += c;
        continue;
      }
      if (pos >= s.size()) break;
      char esc = s[pos++];
      switch (esc) {
        case '"': out += '"'; break;
        case '\\': out += '\\'; break;
        case '/': out += '/'; break;
        case 'b': out += '\b'; break;
        case 'f': out += '\f'; break;
        case 'n': out += '\n'; break;
        case 'r': out += '\r'; break;
        case 't': out += '\t'; break;
        case 'u': {
          if (pos + 4 > s.size()) throw std::runtime_error("bad unicode escape");
          int code = static_cast<int>(std::strtol(s.substr(pos, 4).c_str(), nullptr, 16));
          pos += 4;
          if (code < 0x80) {
            out += static_cast<char>(code);
          } else if (code < 0x800) {
            out += static_cast<char>(0xC0 | (code >> 6));
            out += static_cast<char>(0x80 | (code & 0x3F));
          } else {
            out += static_cast<char>(0xE0 | (code >> 12));
            out += static_cast<char>(0x80 | ((code >> 6) & 0x3F));
            out += static_cast<char>(0x80 | (code & 0x3F));
          }
          break;
        }
        default:
          throw std::runtime_error("bad escape sequence");
      }
    }
    throw std::runtime_error("unterminated string");
  }

  static Json parse_number(const std::string& s, size_t& pos) {
    size_t start = pos;
    while (pos < s.size() && (std::isdigit(static_cast<unsigned char>(s[pos])) || s[pos] == '-' ||
                             s[pos] == '+' || s[pos] == '.' || s[pos] == 'e' || s[pos] == 'E'))
      pos++;
    if (start == pos) throw std::runtime_error("invalid JSON value");
    return Json(std::strtod(s.substr(start, pos - start).c_str(), nullptr));
  }
};

inline bool json_equal(const Json& a, const Json& b) {
  if (a.is_null() || b.is_null()) return a.is_null() && b.is_null();
  if (a.is_num() && b.is_num()) return std::fabs(a.number - b.number) <= 1e-9;
  if (a.type != b.type) return false;
  switch (a.type) {
    case Json::Type::Bool:
      return a.boolean == b.boolean;
    case Json::Type::Str:
      return a.text == b.text;
    case Json::Type::Arr: {
      if (a.items.size() != b.items.size()) return false;
      for (size_t i = 0; i < a.items.size(); i++)
        if (!json_equal(a.items[i], b.items[i])) return false;
      return true;
    }
    case Json::Type::Obj: {
      if (a.fields.size() != b.fields.size()) return false;
      for (const auto& field : a.fields) {
        if (!b.has(field.first)) return false;
        if (!json_equal(field.second, b[field.first])) return false;
      }
      return true;
    }
    default:
      return true;
  }
}

}  // namespace lab
