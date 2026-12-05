// Print references to each address given as a script argument (hex), with the containing function.
// An odd address at an instruction's + 1 (a Thumb function as symbols.ld gives it) means the instruction.
// @category NML3DLS
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Function;
import ghidra.program.model.symbol.Reference;

public class Refs extends GhidraScript {
    @Override
    public void run() throws Exception {
        for (String arg : getScriptArgs()) {
            long a = Long.decode(arg);
            if ((a & 1) == 1 && getInstructionAt(toAddr(a - 1)) != null) a -= 1;
            Address target = toAddr(a);
            println("refs to " + target + ":");
            for (Reference r : getReferencesTo(target)) {
                Function f = getFunctionContaining(r.getFromAddress());
                println("  " + r.getFromAddress() + "  " + r.getReferenceType()
                        + "  in " + (f == null ? "<no function>" : f.getName() + " @ " + f.getEntryPoint()));
            }
        }
    }
}
