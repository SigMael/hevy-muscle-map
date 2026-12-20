package fr.musclemap.infra;

import java.util.List;
import java.util.Map;

import software.amazon.awscdk.services.budgets.CfnBudget;
import software.amazon.awscdk.services.budgets.CfnBudget.BudgetDataProperty;
import software.amazon.awscdk.services.budgets.CfnBudget.NotificationProperty;
import software.amazon.awscdk.services.budgets.CfnBudget.NotificationWithSubscribersProperty;
import software.amazon.awscdk.services.budgets.CfnBudget.SpendProperty;
import software.amazon.awscdk.services.budgets.CfnBudget.SubscriberProperty;
import software.constructs.Construct;

/**
 * A monthly budget for Muscle Map alone, its resources tagged by the stack: the owner gets an e-mail at 80 % of it, and
 * when the month is forecast to go beyond.
 */
public class Budget extends Construct {

    /**
     * About 4.6 € a month, far above what the app should cost: AWS Budgets counts in dollars by default.
     */
    public static final int MONTHLY_LIMIT_USD = 5;

    private static final int ALERT_PERCENT = 80;

    private static final int FORECAST_PERCENT = 100;

    public Budget(Construct scope, String id, String ownerEmail) {
        super(scope, id);
        CfnBudget.Builder.create(this, "Monthly")
                .budget(BudgetDataProperty.builder()
                        .budgetName("hevy-muscle-map-monthly")
                        .budgetType("COST")
                        .timeUnit("MONTHLY")
                        .budgetLimit(SpendProperty.builder().amount(MONTHLY_LIMIT_USD).unit("USD").build())
                        .costFilters(Map.of("TagKeyValue", List.of("user:app$" + AwsTarget.APP_TAG)))
                        .build())
                .notificationsWithSubscribers(List.of(
                        alert("ACTUAL", ALERT_PERCENT, ownerEmail),
                        alert("FORECASTED", FORECAST_PERCENT, ownerEmail)))
                .build();
    }

    private static NotificationWithSubscribersProperty alert(String type, int percent, String ownerEmail) {
        return NotificationWithSubscribersProperty.builder()
                .notification(NotificationProperty.builder()
                        .notificationType(type)
                        .comparisonOperator("GREATER_THAN")
                        .threshold(percent)
                        .thresholdType("PERCENTAGE")
                        .build())
                .subscribers(List.of(SubscriberProperty.builder()
                        .subscriptionType("EMAIL")
                        .address(ownerEmail)
                        .build()))
                .build();
    }

}
