#include "../shields/orla_alias.h"
#include <array>
#include <cassert>
struct Entry {
  enum class Type { kData, kAlias };
  Type kind;
  std::string_view target;
  Type type() const { return kind; }
  const Entry& AsAlias() const { return *this; }
  auto alias_target() const { return target; }
};
int main() {
  using namespace net::orla;
  static_assert(TrackerAlias("edge.omtrdc.net."));
  static_assert(TrackerAlias("doubleclick.net"));
  static_assert(!TrackerAlias("notdoubleclick.net"));
  static_assert(!TrackerAlias("doubleclick.net.test"));
  static_assert(!TrackerAlias(""));
  constexpr Entry data{Entry::Type::kData,"omtrdc.net"};
  constexpr Entry normal{Entry::Type::kAlias,"shop.example.org"};
  constexpr Entry hidden{Entry::Type::kAlias,"xyz.doubleclick.net"};
  assert(!HasTrackerAlias(std::array{&data,&normal}));
  assert(HasTrackerAlias(std::array{&data,&normal,&hidden}));
}
