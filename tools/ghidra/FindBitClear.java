// List instructions that clear a given bit mask (bic #mask / and #~mask) followed by a store,
// inside functions that load a given pointer from a literal pool.
//   args: <pointer hex> <mask hex>
// @category NML3DLS
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.*;
import ghidra.program.model.scalar.Scalar;
import ghidra.program.model.symbol.Reference;
import java.util.*;

public class FindBitClear extends GhidraScript {
    @Override
    public void run() throws Exception {
        String[] a = getScriptArgs();
        long ptr = Long.decode(a[0]);
        long mask = Long.decode(a[1]);
        Set<Function> funcs = new TreeSet<>(Comparator.comparing(Function::getEntryPoint));
        byte[] pat = new byte[] {(byte) ptr, (byte) (ptr >> 8), (byte) (ptr >> 16), (byte) (ptr >> 24)};
        for (Address lit = find(null, pat); lit != null; lit = find(lit.add(1), pat)) {
            for (Reference r : getReferencesTo(lit)) {
                Function f = getFunctionContaining(r.getFromAddress());
                if (f != null) funcs.add(f);
            }
        }
        Listing listing = currentProgram.getListing();
        for (Function f : funcs) {
            for (Instruction ins : listing.getInstructions(f.getBody(), true)) {
                String m = ins.getMnemonicString().toLowerCase();
                boolean bic = m.startsWith("bic") && hasScalar(ins, mask);
                boolean and = m.startsWith("and") && hasScalar(ins, ~mask & 0xffffffffL);
                if (!bic && !and) continue;
                Instruction next = ins.getNext();
                for (int i = 0; i < 3 && next != null; i++, next = next.getNext()) {
                    if (next.getMnemonicString().toLowerCase().startsWith("str")) {
                        println(f.getName() + "  " + ins.getAddress() + ": " + ins + "   ->  " + next.getAddress() + ": " + next);
                        break;
                    }
                }
            }
        }
    }

    private boolean hasScalar(Instruction ins, long value) {
        for (int i = 0; i < ins.getNumOperands(); i++)
            for (Object o : ins.getOpObjects(i))
                if (o instanceof Scalar s && (s.getUnsignedValue() & 0xffffffffL) == value) return true;
        return false;
    }
}
