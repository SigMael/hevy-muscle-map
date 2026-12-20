package fr.musclemap.infra;

import static java.util.function.Predicate.not;

import java.nio.file.Path;
import java.util.Optional;

import software.amazon.awscdk.App;
import software.amazon.awscdk.StackProps;

/**
 * The two stacks of Muscle Map: HevyMuscleMapCi, deployed once from my computer, lets GitHub Actions deploy;
 * HevyMuscleMap is the app. The app is left out until the API and the front are built and the owner's address is
 * given, so that HevyMuscleMapCi can be deployed on its own.
 */
public final class MuscleMapInfraApp {

    private MuscleMapInfraApp() {
    }

    public static void main(String[] args) {
        App app = new App();
        StackProps paris = StackProps.builder().env(AwsTarget.paris()).build();
        new MuscleMapCiStack(app, "HevyMuscleMapCi", paris);
        Sources.Check sources = Sources.fromWorkspace(Path.of("..").toAbsolutePath().normalize(),
                Optional.ofNullable(System.getenv("OWNER_EMAIL")).filter(not(String::isBlank)));
        sources.ready().ifPresentOrElse(
                ready -> new MuscleMapStack(app, "HevyMuscleMap", paris, ready),
                () -> System.err.println("HevyMuscleMap left out: " + String.join("; ", sources.missing())));
        app.synth();
    }

}
