package fr.musclemap.infra;

import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.dynamodb.Attribute;
import software.amazon.awscdk.services.dynamodb.AttributeType;
import software.amazon.awscdk.services.dynamodb.BillingMode;
import software.amazon.awscdk.services.dynamodb.Table;
import software.constructs.Construct;

/**
 * The single table of the API, paid per request: nothing to pay when nobody uses the app. Kept if the stack is
 * deleted, so that a mistake does not lose the users' corrections.
 */
public class Store extends Construct {

    public static final String TABLE_NAME = "hevy-muscle-map";

    private final Table table;

    public Store(Construct scope, String id) {
        super(scope, id);
        table = Table.Builder.create(this, "Table")
                .tableName(TABLE_NAME)
                .partitionKey(Attribute.builder().name("pk").type(AttributeType.STRING).build())
                .sortKey(Attribute.builder().name("sk").type(AttributeType.STRING).build())
                .billingMode(BillingMode.PAY_PER_REQUEST)
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();
    }

    public Table table() {
        return table;
    }

}
