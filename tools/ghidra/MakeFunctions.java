// Disassemble and create a function at each address given as a script argument (hex, Thumb).
// Optional names: 0x4dbb8=Reset_Handler
// @category NML3DLS
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Function;
import ghidra.program.model.symbol.SourceType;

public class MakeFunctions extends GhidraScript {
    @Override
    public void run() throws Exception {
        for (String arg : getScriptArgs()) {
            String[] parts = arg.split("=", 2);
            Address a = toAddr(Long.decode(parts[0]) & ~1L);
            disassemble(a);
            Function f = getFunctionAt(a);
            if (f == null) f = createFunction(a, null);
            if (f == null) { println("failed at " + a); continue; }
            if (parts.length == 2) f.setName(parts[1], SourceType.USER_DEFINED);
            println("function " + f.getName() + " @ " + a + " (" + f.getBody().getNumAddresses() + " bytes)");
        }
        analyzeChanges(currentProgram);
    }
}
