// For each literal-pool address given (hex), find the instructions that load it into a register and
// print every later [thatReg,#imm] access within the next N instructions (same function), with the
// absolute address base+imm. Heuristic: stops following a register once it is overwritten.
// Usage: RegOffsets.java <window> <literalAddr>...
// @category NML3DLS
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Instruction;
import ghidra.program.model.scalar.Scalar;
import ghidra.program.model.lang.Register;
import ghidra.program.model.symbol.Reference;

public class RegOffsets extends GhidraScript {
    @Override
    public void run() throws Exception {
        String[] args = getScriptArgs();
        int window = Integer.decode(args[0]);
        for (int a = 1; a < args.length; a++) {
            Address lit = toAddr(Long.decode(args[a]));
            long base = getInt(lit) & 0xffffffffL;
            for (Reference r : getReferencesTo(lit)) {
                Instruction ins = getInstructionAt(r.getFromAddress());
                if (ins == null || !ins.getMnemonicString().startsWith("ldr")) continue;
                Object[] dst = ins.getOpObjects(0);
                if (dst.length != 1 || !(dst[0] instanceof Register)) continue;
                Register reg = (Register) dst[0];
                Instruction cur = ins.getNext();
                for (int n = 0; n < window && cur != null; n++, cur = cur.getNext()) {
                    String text = cur.toString();
                    String rn = reg.getName();
                    if (text.contains("[" + rn + ",#") || text.contains("[" + rn + "]")) {
                        long imm = 0;
                        int i = text.indexOf("[" + rn + ",#");
                        if (i >= 0) {
                            String s = text.substring(i + rn.length() + 3).replaceAll("[\\]!].*", "");
                            imm = Long.decode(s);
                        }
                        println(String.format("%s base %08x +%x = %08x  %s", cur.getAddress(), base, imm, base + imm, text));
                    }
                    Object[] d0 = cur.getNumOperands() > 0 ? cur.getOpObjects(0) : new Object[0];
                    if (d0.length == 1 && d0[0] instanceof Register && ((Register) d0[0]).equals(reg)
                            && !cur.getMnemonicString().startsWith("str") && !cur.getMnemonicString().startsWith("cmp")
                            && !cur.getMnemonicString().startsWith("tst")) break;
                }
            }
        }
    }
}
