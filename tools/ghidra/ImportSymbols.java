// Apply the firmware's names (firmware/v2.2.0/symbols.ld) to the program: create each function
// (disassembling it first) and name it, label each data item. Script argument: symbols.ld. Run on
// a fresh, analysed import of code.bin. The C code's fw_ is dropped: the project uses our names.
// @category NML3DLS
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Function;
import ghidra.program.model.symbol.SourceType;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class ImportSymbols extends GhidraScript {
    // `fw_name = 0x00009FFB;`, or a function without a name: `/* 0x0000213D: ... */`
    private static final Pattern NAMED = Pattern.compile("^(\\w+) = 0x([0-9A-Fa-f]+);");
    private static final Pattern UNNAMED = Pattern.compile("^/\\* 0x([0-9A-Fa-f]+): ");
    private static final long RAM = 0x20000000L;

    @Override
    public void run() throws Exception {
        int functions = 0, labels = 0, failed = 0;
        for (String line : Files.readAllLines(Path.of(getScriptArgs()[0]))) {
            Matcher named = NAMED.matcher(line), unnamed = UNNAMED.matcher(line);
            String name;
            long value;
            if (named.find()) {
                name = named.group(1).startsWith("fw_") ? named.group(1).substring(3) : named.group(1);
                value = Long.parseLong(named.group(2), 16);
            } else if (unnamed.find()) {
                name = "";
                value = Long.parseLong(unnamed.group(1), 16);
            } else {
                continue;
            }
            if (value < RAM && (value & 1) == 1) { // Thumb code: a function
                Address a = toAddr(value - 1);
                disassemble(a);
                Function fn = getFunctionAt(a);
                if (fn == null) fn = createFunction(a, null);
                if (fn == null) { println("failed: function at " + a); failed++; continue; }
                if (!name.isEmpty()) fn.setName(name, SourceType.USER_DEFINED);
                functions++;
            } else {
                createLabel(toAddr(value), name, true, SourceType.USER_DEFINED);
                labels++;
            }
        }
        analyzeChanges(currentProgram);
        println(functions + " functions, " + labels + " data labels, " + failed + " failed");
    }
}
