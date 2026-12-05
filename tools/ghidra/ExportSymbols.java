// Write the names given in the program (user-defined functions and labels) as symbols.ld lines, in
// address order, to the file given as script argument: compare it with firmware/v2.2.0/symbols.ld
// to find names given in Ghidra but not recorded yet (`make names`). Functions without a name are left out.
// @category NML3DLS
import ghidra.app.script.GhidraScript;
import ghidra.program.model.symbol.SourceType;
import ghidra.program.model.symbol.Symbol;
import ghidra.program.model.symbol.SymbolIterator;
import ghidra.program.model.symbol.SymbolType;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.TreeMap;

public class ExportSymbols extends GhidraScript {
    @Override
    public void run() throws Exception {
        TreeMap<Long, String> lines = new TreeMap<>();
        SymbolIterator it = currentProgram.getSymbolTable().getAllSymbols(true);
        while (it.hasNext()) {
            Symbol s = it.next();
            if (s.getSource() != SourceType.USER_DEFINED) continue;
            String name = s.getName();
            boolean library = name.startsWith("lv_") || name.startsWith("f_") || name.equals("memcpy");
            long value = s.getAddress().getOffset() + (s.getSymbolType() == SymbolType.FUNCTION ? 1 : 0);
            lines.put(value, String.format("%s = 0x%08X;%n", library ? name : "fw_" + name, value));
        }
        Files.writeString(Path.of(getScriptArgs()[0]), String.join("", lines.values()));
    }
}
