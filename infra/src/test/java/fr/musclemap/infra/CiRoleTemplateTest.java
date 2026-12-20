package fr.musclemap.infra;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;

public class CiRoleTemplateTest {

    private final String template = read();

    private static String read() {
        try {
            return Files.readString(Path.of("ci-role.yaml"));
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    public void isTakenOnlyByTheMainBranchOfThisRepository() {
        assertThat(template)
                .contains("RoleName: hevy-muscle-map-github-deploy")
                .contains("\"token.actions.githubusercontent.com:aud\": sts.amazonaws.com")
                .contains("\"token.actions.githubusercontent.com:sub\": repo:" + AwsTarget.GITHUB_SUBJECT_REPOSITORY
                        + ":ref:refs/heads/" + AwsTarget.DEPLOYED_BRANCH);
    }

    @Test
    public void canOnlyDeployThroughCdkAndReadTheAppStack() {
        assertThat(template)
                .contains("role/cdk-hnb659fds-*", "stack/HevyMuscleMap/*")
                .doesNotContain("Action: \"*\"", "Resource: \"*\"")
                .doesNotContainPattern("\\d{12}");
    }

}
