package fr.musclemap.infra;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import software.amazon.awscdk.App;
import software.amazon.awscdk.AppProps;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

public class MuscleMapCiStackTest {

    private static Template synthesize(Map<String, Object> context) {
        App app = new App(AppProps.builder().context(context).build());
        return Template.fromStack(new MuscleMapCiStack(app, "HevyMuscleMapCi",
                StackProps.builder().env(AwsTarget.paris()).build()));
    }

    @Nested
    public class DeployRole {

        private final Template template = synthesize(Map.of());

        @Test
        public void isTakenOnlyByTheMainBranchOfTheRepository() {
            template.hasResourceProperties("AWS::IAM::Role", Map.of(
                    "RoleName", "hevy-muscle-map-github-deploy",
                    "AssumeRolePolicyDocument", Map.of("Statement", List.of(Match.objectLike(Map.of(
                            "Action", "sts:AssumeRoleWithWebIdentity",
                            "Condition", Map.of("StringEquals", Map.of(
                                    "token.actions.githubusercontent.com:aud", "sts.amazonaws.com",
                                    "token.actions.githubusercontent.com:sub",
                                    "repo:SigMael@37075165/hevy-muscle-map@1504496051:ref:refs/heads/main"))))))));
        }

        @Test
        public void canOnlyDeployThroughCdkAndReadTheAppStack() {
            template.hasResourceProperties("AWS::IAM::Policy", Map.of("PolicyDocument", Map.of("Statement", List.of(
                    Match.objectLike(Map.of("Effect", "Allow", "Action", "sts:AssumeRole")),
                    Match.objectLike(Map.of("Effect", "Allow", "Action", "cloudformation:DescribeStacks"))))));
            assertThat(template.toJSON().toString())
                    .contains(":role/cdk-hnb659fds-*", ":stack/HevyMuscleMap/*")
                    .doesNotContainPattern("\\d{12}");
        }

    }

    @Nested
    public class GitHubProvider {

        @Test
        public void isCreatedWhenTheAccountHasNone() {
            synthesize(Map.of()).resourceCountIs("Custom::AWSCDKOpenIdConnectProvider", 1);
        }

        @Test
        public void isReusedWhenTheAccountHasOneAlready() {
            synthesize(Map.of(MuscleMapCiStack.EXISTING_PROVIDER_CONTEXT,
                    "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"))
                    .resourceCountIs("Custom::AWSCDKOpenIdConnectProvider", 0);
        }

    }

}
