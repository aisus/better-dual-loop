// Print disassembly for each range given as <start hex>:<end hex>. Undisassembled code at a range
// start is disassembled on the fly (not persisted unless GHIDRA_WRITE is set). An odd start (a Thumb
// function as symbols.ld gives it, address + 1) starts at the even address.
// @category NML3DLS
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Instruction;

public class Disasm extends GhidraScript {
    @Override
    public void run() throws Exception {
        for (String arg : getScriptArgs()) {
            String[] p = arg.split(":");
            Address end = toAddr(Long.decode(p[1]));
            Address start = toAddr(Long.decode(p[0]) & ~1L);
            Instruction ins = getInstructionAt(start);
            if (ins == null && getDataAt(start) == null) {
                disassemble(start);   // not saved in read-only mode
                ins = getInstructionAt(start);
            }
            if (ins == null) ins = getInstructionAfter(start);
            StringBuilder sb = new StringBuilder();
            var f = ins == null ? null : getFunctionContaining(ins.getAddress());
            sb.append("; in " + (f == null ? "<no function>" : f.getName() + " @ " + f.getEntryPoint()) + "\n");
            for (; ins != null && ins.getAddress().compareTo(end) < 0; ins = ins.getNext()) {
                StringBuilder hex = new StringBuilder();
                for (byte b : ins.getBytes()) hex.append(String.format("%02x", b));
                sb.append(String.format("%s  %-10s %s%n", ins.getAddress(), hex, ins));
            }
            println(sb.toString());
        }
    }
}
