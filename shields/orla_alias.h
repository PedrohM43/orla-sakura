// Copyright 2026 Orla contributors
#ifndef NET_DNS_ORLA_ALIAS_H_
#define NET_DNS_ORLA_ALIAS_H_

#include <string_view>

namespace net::orla {

constexpr bool TrackerAlias(std::string_view target) {
  // HostResolverInternalAliasResult supplies canonical DNS names.
  if (target.ends_with('.')) {
    target.remove_suffix(1);
  }
  constexpr std::string_view suffixes[] = {
      "adobedc.net", "adsrvr.org", "doubleclick.net", "eulerian.net",
      "google-analytics.com", "omtrdc.net", "sc.omtrdc.net",
      "tracking.epsilon.com", "analytics.yahoo.com"};
  for (auto suffix : suffixes) {
    if (target == suffix ||
        (target.size() > suffix.size() && target.ends_with(suffix) &&
         target[target.size() - suffix.size() - 1] == '.')) {
      return true;
    }
  }
  return false;
}

template <class Records>
bool HasTrackerAlias(const Records& records) {
  for (const auto& record : records) {
    if (record->type() == decltype(record->type())::kAlias &&
        TrackerAlias(record->AsAlias().alias_target())) {
      return true;
    }
  }
  return false;
}
}  // namespace net::orla

#endif  // NET_DNS_ORLA_ALIAS_H_
