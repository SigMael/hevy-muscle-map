package fr.musclemap.infra;

import software.amazon.awscdk.CfnOutput;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.constructs.Construct;

/**
 * The app, serverless from end to end so that it costs nothing while nobody uses it: CloudFront and a private bucket
 * for the front, the Rust API on Lambda, DynamoDB paid per request, settings in SSM Parameter Store, and a budget
 * alert in case something goes wrong.
 */
public class MuscleMapStack extends Stack {

    public MuscleMapStack(Construct scope, String id, StackProps props, Sources sources) {
        super(scope, id, props);
        Tags.of(this).add("app", AwsTarget.APP_TAG);
        Store store = new Store(this, "Store");
        Api api = new Api(this, "Api", sources.lambdaDirectory(), store.table());
        Site site = new Site(this, "Site", sources.siteDirectory(), api.host());
        new Budget(this, "Budget", sources.ownerEmail());
        CfnOutput.Builder.create(this, "PublicUrl").value(site.publicUrl()).build();
        CfnOutput.Builder.create(this, "RedirectUri").value(site.publicUrl() + "/auth/callback").build();
        CfnOutput.Builder.create(this, "WebhookUrl").value(site.publicUrl() + "/webhooks/hevy").build();
    }

}
