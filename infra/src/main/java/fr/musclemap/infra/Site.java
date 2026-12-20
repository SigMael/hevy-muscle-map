package fr.musclemap.infra;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.CachePolicy;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.Function;
import software.amazon.awscdk.services.cloudfront.FunctionAssociation;
import software.amazon.awscdk.services.cloudfront.FunctionCode;
import software.amazon.awscdk.services.cloudfront.FunctionEventType;
import software.amazon.awscdk.services.cloudfront.FunctionRuntime;
import software.amazon.awscdk.services.cloudfront.OriginRequestPolicy;
import software.amazon.awscdk.services.cloudfront.PriceClass;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.HttpOrigin;
import software.amazon.awscdk.services.cloudfront.origins.HttpOriginProps;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.deployment.BucketDeployment;
import software.amazon.awscdk.services.s3.deployment.CacheControl;
import software.amazon.awscdk.services.s3.deployment.Source;
import software.amazon.awscdk.services.ssm.StringParameter;
import software.constructs.Construct;

/**
 * One HTTPS address for the app: the built front from a private bucket, and the API paths passed on, uncached and
 * with the visitor's cookies, to the API with a secret header proving they came through CloudFront. The address is
 * written to SSM, where the API reads it to build its OAuth redirect URI.
 */
public class Site extends Construct {

    /**
     * Paths the API answers; everything else is the front.
     */
    public static final List<String> API_PATHS = List.of("/api/*", "/auth/*", "/webhooks/*");

    public static final String ORIGIN_HEADER = "x-origin-verify";

    private static final String PAGE = "index.html";

    private final Distribution distribution;

    public Site(Construct scope, String id, Path siteDirectory, String apiHost) {
        super(scope, id);
        Bucket bucket = Bucket.Builder.create(this, "Bucket")
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .encryption(BucketEncryption.S3_MANAGED)
                .enforceSsl(true)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .build();
        Function routing = Function.Builder.create(this, "Routing")
                .runtime(FunctionRuntime.JS_2_0)
                .code(FunctionCode.fromInline(SiteRouting.CODE))
                .build();
        String originSecret = StringParameter.valueForStringParameter(this,
                AwsTarget.parameter("origin-verify"));
        HttpOrigin api = new HttpOrigin(apiHost, HttpOriginProps.builder()
                .customHeaders(Map.of(ORIGIN_HEADER, originSecret))
                .build());
        BehaviorOptions toApi = BehaviorOptions.builder()
                .origin(api)
                .viewerProtocolPolicy(ViewerProtocolPolicy.HTTPS_ONLY)
                .allowedMethods(AllowedMethods.ALLOW_ALL)
                .cachePolicy(CachePolicy.CACHING_DISABLED)
                .originRequestPolicy(OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER)
                .build();
        distribution = Distribution.Builder.create(this, "Distribution")
                .defaultRootObject(PAGE)
                .priceClass(PriceClass.PRICE_CLASS_100)
                .defaultBehavior(BehaviorOptions.builder()
                        .origin(S3BucketOrigin.withOriginAccessControl(bucket))
                        .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                        .functionAssociations(List.of(FunctionAssociation.builder()
                                .function(routing)
                                .eventType(FunctionEventType.VIEWER_REQUEST)
                                .build()))
                        .build())
                .additionalBehaviors(API_PATHS.stream().collect(Collectors.toMap(path -> path, path -> toApi)))
                .build();
        BucketDeployment.Builder.create(this, "Deployment")
                .sources(List.of(Source.asset(siteDirectory.toString())))
                .exclude(List.of(PAGE))
                .destinationBucket(bucket)
                .distribution(distribution)
                .distributionPaths(List.of("/*"))
                .build();
        BucketDeployment.Builder.create(this, "PageDeployment")
                .sources(List.of(Source.asset(siteDirectory.toString())))
                .exclude(List.of("*"))
                .include(List.of(PAGE))
                .prune(false)
                .cacheControl(List.of(CacheControl.noCache()))
                .destinationBucket(bucket)
                .distribution(distribution)
                .distributionPaths(List.of("/" + PAGE))
                .build();
        StringParameter.Builder.create(this, "PublicUrl")
                .parameterName(AwsTarget.parameter("public-url"))
                .stringValue(publicUrl())
                .build();
    }

    public String publicUrl() {
        return "https://" + distribution.getDistributionDomainName();
    }

}
