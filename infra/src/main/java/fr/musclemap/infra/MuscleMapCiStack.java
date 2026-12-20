package fr.musclemap.infra;

import java.util.List;
import java.util.Map;

import software.amazon.awscdk.CfnOutput;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.iam.IOpenIdConnectProvider;
import software.amazon.awscdk.services.iam.OpenIdConnectProvider;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.Role;
import software.amazon.awscdk.services.iam.WebIdentityPrincipal;
import software.constructs.Construct;

/**
 * Lets the workflow of the main branch of the repository deploy Muscle Map, without any stored key: GitHub proves
 * who it is to AWS by OpenID Connect, and the role it gets can only take the roles CDK deploys with and read the
 * stack. Deployed once, from my computer, by infra/scripts/bootstrap-ci.sh.
 */
public class MuscleMapCiStack extends Stack {

    public static final String ROLE_NAME = "hevy-muscle-map-github-deploy";

    public static final String GITHUB_ISSUER = "token.actions.githubusercontent.com";

    /**
     * The OpenID Connect provider of GitHub, when the account has one already (MyGarden's and MyDog's): an account
     * has one per issuer.
     */
    public static final String EXISTING_PROVIDER_CONTEXT = "githubOidcProviderArn";

    private static final Duration SESSION = Duration.hours(1);

    public MuscleMapCiStack(Construct scope, String id, StackProps props) {
        super(scope, id, props);
        IOpenIdConnectProvider github = githubProvider();
        Role role = Role.Builder.create(this, "DeployRole")
                .roleName(ROLE_NAME)
                .maxSessionDuration(SESSION)
                .assumedBy(new WebIdentityPrincipal(github.getOpenIdConnectProviderArn(), Map.of(
                        "StringEquals", Map.of(
                                GITHUB_ISSUER + ":aud", "sts.amazonaws.com",
                                GITHUB_ISSUER + ":sub", "repo:" + AwsTarget.GITHUB_SUBJECT_REPOSITORY + ":ref:refs/heads/"
                                        + AwsTarget.DEPLOYED_BRANCH))))
                .build();
        role.addToPolicy(statement(List.of("sts:AssumeRole"),
                List.of("arn:aws:iam::" + getAccount() + ":role/cdk-hnb659fds-*")));
        role.addToPolicy(statement(List.of("cloudformation:DescribeStacks"),
                List.of("arn:aws:cloudformation:" + getRegion() + ":" + getAccount() + ":stack/HevyMuscleMap/*")));
        CfnOutput.Builder.create(this, "DeployRoleArn").value(role.getRoleArn()).build();
    }

    private IOpenIdConnectProvider githubProvider() {
        Object existing = getNode().tryGetContext(EXISTING_PROVIDER_CONTEXT);
        return existing instanceof String arn && !arn.isBlank()
                ? OpenIdConnectProvider.fromOpenIdConnectProviderArn(this, "GitHub", arn)
                : OpenIdConnectProvider.Builder.create(this, "GitHub")
                        .url("https://" + GITHUB_ISSUER)
                        .clientIds(List.of("sts.amazonaws.com"))
                        .build();
    }

    private static PolicyStatement statement(List<String> actions, List<String> resources) {
        return PolicyStatement.Builder.create().actions(actions).resources(resources).build();
    }

}
