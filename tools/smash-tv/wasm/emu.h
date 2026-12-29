// The few things of MAME's emu.h / disasmintf.h that 34010dsm.cpp uses, so that it compiles alone.
#pragma once
#include <cstdint>
#include <cstdio>
#include <ostream>
using u8 = uint8_t; using u16 = uint16_t; using u32 = uint32_t; using u64 = uint64_t; using offs_t = u32;
namespace util {
template <typename... T> void stream_format(std::ostream &s, const char *f, T... a) { char b[128]; snprintf(b, sizeof b, f, a...); s << b; }
class disasm_interface {
public:
	static constexpr u32 SUPPORTED = 0x80000000, STEP_OUT = 0x40000000, STEP_OVER = 0x20000000, STEP_COND = 0x10000000, LENGTHMASK = 0xffff;
	static constexpr u32 step_over_extra(u32 x) { return x << 26; }
	class data_buffer {
	public:
		const u8 *rom; u32 base, bytes;
		u16 r16(offs_t pc) const { u32 o = (pc - base) >> 3; return o + 1 < bytes ? rom[o] | rom[o + 1] << 8 : 0; }
		u32 r32(offs_t pc) const { return r16(pc) | u32(r16(pc + 16)) << 16; }
	};
	virtual ~disasm_interface() = default;
	virtual u32 opcode_alignment() const = 0;
	virtual offs_t disassemble(std::ostream &stream, offs_t pc, const data_buffer &opcodes, const data_buffer &params) = 0;
};
}
