import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Set;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipInputStream;

final class ZipStreamSmoke {
    public static void main(String[] args) throws IOException {
        if (args.length != 5) {
            throw new IOException("需要恰好五个 ZIP，收到 " + args.length + " 个");
        }
        Set<Path> files = new HashSet<>();
        for (String arg : args) {
            Path path = Path.of(arg).toRealPath();
            if (!files.add(path)) {
                throw new IOException("重复的 ZIP：" + path);
            }
            check(path);
        }
    }

    private static void check(Path path) throws IOException {
        Set<String> names = new HashSet<>();
        byte[] buffer = new byte[8192];
        try (ZipFile central = new ZipFile(path.toFile());
             ZipInputStream stream = new ZipInputStream(Files.newInputStream(path))) {
            for (ZipEntry entry; (entry = stream.getNextEntry()) != null; stream.closeEntry()) {
                String name = entry.getName();
                ZipEntry index = central.getEntry(name);
                if (!names.add(name) || index == null || !name.equals(index.getName())) {
                    throw new IOException(path + " 条目重复或不存在于中央目录：" + name);
                }
                CRC32 crc = new CRC32();
                long size = 0;
                for (int count; (count = stream.read(buffer)) != -1; ) {
                    crc.update(buffer, 0, count);
                    size += count;
                }
                if (size != index.getSize() || crc.getValue() != index.getCrc()) {
                    throw new IOException(path + " 流式数据与中央目录不一致：" + name);
                }
            }
            if (names.size() != central.size() || !names.contains("pack.mcmeta")) {
                throw new IOException(path + " 流式条目集合不完整");
            }
        }
        System.out.printf("已流式读取 %s 的 %d 个条目%n", path.getFileName(), names.size());
    }
}
