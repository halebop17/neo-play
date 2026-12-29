// dis(rom, bytes, base): the TMS34010 listing that MAME's unidasm prints ("-arch tms34010 -basepc <base>"), as a string (free it with free())
#include "emu.h"
#include "34010dsm.h"
#include <cstring>
#include <sstream>
#include <string>
extern "C" char *dis(const u8 *rom, u32 bytes, u32 base) {
	tms34010_disassembler d(false);
	util::disasm_interface::data_buffer b{}; b.rom = rom; b.base = base; b.bytes = bytes;
	std::string out;
	for (u32 o = 0; o < bytes * 8; ) {
		const u32 pc = base + o;
		std::ostringstream s;
		const u32 n = (d.disassemble(s, pc, b, b) & util::disasm_interface::LENGTHMASK) / 16;
		char t[16]; snprintf(t, sizeof t, "%08x: ", pc); out += t;
		std::string w;
		for (u32 i = 0; i < n; i++) { snprintf(t, sizeof t, "%04x ", b.r16(pc + 16 * i)); w += t; }
		w.resize(26, ' ');
		out += w; out += s.str(); out += '\n';
		o += 16 * n;
	}
	return strdup(out.c_str());
}
