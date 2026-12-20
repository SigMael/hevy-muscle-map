package fr.musclemap.infra;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * What the app stack is built from: the API compiled for Lambda, the built front, and the owner's address for the
 * budget alerts. Missing pieces are named, so that the CI stack can be deployed before anything is built.
 */
public record Sources(Path lambdaDirectory, Path siteDirectory, String ownerEmail) {

    public static final Path LAMBDA = Path.of("target", "lambda", "muscle-api");

    public static final Path SITE = Path.of("web", "dist", "web", "browser");

    public record Check(Optional<Sources> ready, List<String> missing) {
    }

    /**
     * Looks for the built pieces under the repository root.
     */
    public static Check fromWorkspace(Path root, Optional<String> ownerEmail) {
        Path lambda = root.resolve(LAMBDA);
        Path site = root.resolve(SITE);
        List<String> missing = new ArrayList<>();
        if (!Files.isRegularFile(lambda.resolve("bootstrap"))) {
            missing.add("API not built (cargo lambda build --release --arm64 -p muscle-api)");
        }
        if (!Files.isRegularFile(site.resolve("index.html"))) {
            missing.add("front not built (cd web && npm run build)");
        }
        if (ownerEmail.isEmpty()) {
            missing.add("OWNER_EMAIL not set (budget alerts)");
        }
        Optional<Sources> ready = missing.isEmpty()
                ? Optional.of(new Sources(lambda, site, ownerEmail.orElseThrow()))
                : Optional.empty();
        return new Check(ready, missing);
    }

}
