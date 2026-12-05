// Decompile the functions containing each address given as a script argument (hex).
// @category NML3DLS
import ghidra.app.decompiler.DecompInterface;
import ghidra.app.decompiler.DecompileResults;
import ghidra.app.script.GhidraScript;
import ghidra.program.model.listing.Function;

public class Decompile extends GhidraScript {
    @Override
    public void run() throws Exception {
        DecompInterface ifc = new DecompInterface();
        ifc.openProgram(currentProgram);
        for (String arg : getScriptArgs()) {
            Function f = getFunctionContaining(toAddr(Long.decode(arg)));
            if (f == null) {
                println("no function at " + arg);
                continue;
            }
            DecompileResults res = ifc.decompileFunction(f, 60, monitor);
            println("// ===== " + f.getName() + " @ " + f.getEntryPoint() + " =====\n"
                    + (res.decompileCompleted() ? res.getDecompiledFunction().getC() : res.getErrorMessage()));
        }
        ifc.dispose();
    }
}
