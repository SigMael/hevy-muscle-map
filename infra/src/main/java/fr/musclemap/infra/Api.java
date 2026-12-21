package fr.musclemap.infra;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Fn;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.services.dynamodb.Table;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.Architecture;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.lambda.Function;
import software.amazon.awscdk.services.lambda.FunctionUrl;
import software.amazon.awscdk.services.lambda.FunctionUrlAuthType;
import software.amazon.awscdk.services.lambda.FunctionUrlOptions;
import software.amazon.awscdk.services.lambda.Runtime;
import software.amazon.awscdk.services.logs.LogGroup;
import software.amazon.awscdk.services.logs.RetentionDays;
import software.constructs.Construct;

/**
 * The Rust API on Lambda: it only runs, and only costs, while it answers a request, starting in a fraction of a
 * second. Reached through its function URL, which only answers requests carrying the header CloudFront adds.
 */
public class Api extends Construct {

    public static final String FUNCTION_NAME = "hevy-muscle-map-api";

    private static final int MEMORY_MB = 256;

    /**
     * Leaves a step of a first import the time to give up on a slow Hevy by itself (see sync.rs).
     */
    private static final Duration TIMEOUT = Duration.seconds(29);

    private final FunctionUrl url;

    public Api(Construct scope, String id, Path lambdaDirectory, Table table) {
        super(scope, id);
        LogGroup logs = LogGroup.Builder.create(this, "Logs")
                .logGroupName("/aws/lambda/" + FUNCTION_NAME)
                .retention(RetentionDays.ONE_WEEK)
                .removalPolicy(RemovalPolicy.DESTROY)
                .build();
        Function function = Function.Builder.create(this, "Function")
                .functionName(FUNCTION_NAME)
                .runtime(Runtime.PROVIDED_AL2023)
                .architecture(Architecture.ARM_64)
                .handler("bootstrap")
                .code(Code.fromAsset(lambdaDirectory.toString()))
                .memorySize(MEMORY_MB)
                .timeout(TIMEOUT)
                .logGroup(logs)
                .environment(Map.of(
                        "PARAMETERS_PREFIX", AwsTarget.PARAMETERS_PREFIX,
                        "TABLE_NAME", table.getTableName(),
                        "RUST_LOG", "info"))
                .build();
        table.grantReadWriteData(function);
        // Written as a pattern rather than granted from the parameters: the public URL parameter depends on the
        // distribution, which depends on this function.
        function.addToRolePolicy(PolicyStatement.Builder.create()
                .actions(List.of("ssm:GetParameters"))
                .resources(List.of("arn:aws:ssm:" + Stack.of(this).getRegion() + ":" + Stack.of(this).getAccount()
                        + ":parameter" + AwsTarget.PARAMETERS_PREFIX + "/*"))
                .build());
        url = function.addFunctionUrl(FunctionUrlOptions.builder()
                .authType(FunctionUrlAuthType.NONE)
                .build());
    }

    /**
     * The host name of the function URL, for CloudFront.
     */
    public String host() {
        return Fn.select(2, Fn.split("/", url.getUrl()));
    }

}
