
from datetime import date, timedelta
from math import sqrt

from sqlalchemy.orm import Session

from app.models import DailySale, Product, Warehouse


DEFAULT_FORECAST_DAYS = 7
DEFAULT_HISTORY_DAYS = 56
DEFAULT_TEST_DAYS = 14
MINIMUM_HISTORY_DAYS = 28
MINIMUM_TRAINING_DAYS = 21
MINIMUM_BACKTEST_TRAINING_DAYS = 28
BACKTEST_STEP_DAYS = 7
RECENT_WINDOW_DAYS = 7
EARLIER_WINDOW_DAYS = 14


def _calculate_mae(actual, predicted):
    """Calculate Mean Absolute Error in units."""
    if not actual:
        return None

    errors = [
        abs(a - p)
        for a, p in zip(actual, predicted)
    ]

    return sum(errors) / len(errors)


def _calculate_rmse(actual, predicted):
    """Calculate Root Mean Squared Error in units."""
    if not actual:
        return None

    squared_errors = [
        (a - p) ** 2
        for a, p in zip(actual, predicted)
    ]

    return sqrt(sum(squared_errors) / len(squared_errors))


def _calculate_wape(actual, predicted):
    """
    Calculate Weighted Absolute Percentage Error.

    Returns None when actual total demand is zero.
    """
    if not actual:
        return None

    actual_total = sum(abs(value) for value in actual)

    if actual_total == 0:
        return None

    absolute_error = sum(
        abs(a - p)
        for a, p in zip(actual, predicted)
    )

    return (absolute_error / actual_total) * 100


def _forecast_naive(history, forecast_days):
    """Repeat the latest observed daily demand."""
    last_value = float(history[-1])

    return [last_value] * forecast_days


def _forecast_moving_average(history, forecast_days):
    """Forecast using the latest seven observations."""
    window = history[-RECENT_WINDOW_DAYS:]

    average = sum(window) / len(window)

    return [average] * forecast_days


def _forecast_trend_adjusted(history, forecast_days):
    """
    Adjust the recent average using the difference
    between recent and earlier average demand.

    Trend adjustment is deliberately capped to reduce
    unstable extrapolation.
    """
    recent = history[-RECENT_WINDOW_DAYS:]

    earlier = history[
        -(RECENT_WINDOW_DAYS + EARLIER_WINDOW_DAYS):
        -RECENT_WINDOW_DAYS
    ]

    recent_average = sum(recent) / len(recent)

    if not earlier:
        return [recent_average] * forecast_days

    earlier_average = sum(earlier) / len(earlier)

    daily_trend = (
        recent_average - earlier_average
    ) / EARLIER_WINDOW_DAYS

    forecasts = []

    for day in range(1, forecast_days + 1):
        adjustment = daily_trend * day

        # Limit the adjustment to 25% of recent average.
        maximum_adjustment = max(
            recent_average * 0.25,
            1.0,
        )

        adjustment = max(
            -maximum_adjustment,
            min(adjustment, maximum_adjustment),
        )

        forecasts.append(
            max(0.0, recent_average + adjustment)
        )

    return forecasts


FORECAST_MODELS = {
    "naive": _forecast_naive,
    "moving_average": _forecast_moving_average,
    "trend_adjusted": _forecast_trend_adjusted,
}



def _backtest_model(history, model_name, test_days):
    """
    Evaluate a forecasting model using rolling-origin backtesting.

    Each fold trains only on observations before its test window.
    Evaluation windows move forward chronologically.
    """
    evaluation_horizon = min(
        test_days,
        BACKTEST_STEP_DAYS,
    )

    minimum_training_days = max(
        MINIMUM_BACKTEST_TRAINING_DAYS,
        MINIMUM_TRAINING_DAYS,
    )

    all_actual = []
    all_predicted = []
    training_sizes = []
    fold_count = 0

    for origin in range(
        minimum_training_days,
        len(history) - evaluation_horizon + 1,
        BACKTEST_STEP_DAYS,
    ):
        training = history[:origin]

        actual = history[
            origin:origin + evaluation_horizon
        ]

        if len(actual) != evaluation_horizon:
            continue

        predicted = FORECAST_MODELS[model_name](
            training,
            evaluation_horizon,
        )

        all_actual.extend(actual)
        all_predicted.extend(predicted)
        training_sizes.append(len(training))

        fold_count += 1

    if fold_count == 0:
        return None

    mae = _calculate_mae(
        all_actual,
        all_predicted,
    )

    rmse = _calculate_rmse(
        all_actual,
        all_predicted,
    )

    wape = _calculate_wape(
        all_actual,
        all_predicted,
    )

    return {
        "model": model_name,
        "folds": fold_count,
        "training_days_min": min(training_sizes),
        "training_days_max": max(training_sizes),
        "test_days_per_fold": evaluation_horizon,
        "total_test_observations": len(all_actual),
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "wape_percentage": (
            round(wape, 2)
            if wape is not None
            else None
        ),
    }

def _select_best_model(history, test_days):
    """Select the model with the lowest valid WAPE."""
    evaluations = []

    for model_name in FORECAST_MODELS:
        result = _backtest_model(
            history,
            model_name,
            test_days,
        )

        if result is not None:
            evaluations.append(result)

    valid_results = [
        result
        for result in evaluations
        if result["wape_percentage"] is not None
    ]

    if not valid_results:
        return {
            "selected_model": None,
            "evaluation": evaluations,
            "selection_reason": (
                "Insufficient evaluation data or zero "
                "actual demand in the test window."
            ),
        }

    best = min(
        valid_results,
        key=lambda item: item["wape_percentage"],
    )

    return {
        "selected_model": best["model"],
        "evaluation": evaluations,
        "selection_reason": (
            "Selected the model with the lowest "
            "historical WAPE."
        ),
    }


def _forecast_pair(
    history,
    forecast_days,
    test_days,
):
    """Generate forecasts and evaluate available models."""
    selection = _select_best_model(
        history,
        test_days,
    )

    selected_model = selection["selected_model"]

    if selected_model is None:
        selected_model = "moving_average"

        selection["selection_reason"] = (
            "Moving average used as a fallback because "
            "model selection was not possible."
        )

    predictions = FORECAST_MODELS[selected_model](
        history,
        forecast_days,
    )

    return {
        "selected_model": selected_model,
        "selection_reason": selection["selection_reason"],
        "evaluation": selection["evaluation"],
        "forecast": [
            {
                "day": index + 1,
                "forecast_date": None,
                "predicted_demand": round(value, 2),
            }
            for index, value in enumerate(predictions)
        ],
        "total_forecast_demand": round(
            sum(predictions),
            2,
        ),
        "average_daily_forecast": round(
            sum(predictions) / forecast_days,
            2,
        ),
    }


def generate_demand_forecasts(
    db: Session,
    forecast_days: int = DEFAULT_FORECAST_DAYS,
    history_days: int = DEFAULT_HISTORY_DAYS,
    test_days: int = DEFAULT_TEST_DAYS,
    product_id: int | None = None,
    warehouse_id: int | None = None,
):
    """
    Generate demand forecasts for all product–warehouse pairs.

    This function:
    1. Retrieves historical daily sales.
    2. Checks data coverage.
    3. Evaluates statistical forecasting models.
    4. Selects the best model using historical WAPE.
    5. Generates future demand forecasts.

    It does not modify inventory or sales records.
    """

    today = date.today()

    start_date = today - timedelta(
        days=history_days - 1
    )

    product_query = db.query(Product)

    if product_id is not None:
        product_query = product_query.filter(
            Product.id == product_id
        )

    products = product_query.order_by(
        Product.sku
    ).all()


    warehouse_query = db.query(Warehouse)

    if warehouse_id is not None:
        warehouse_query = warehouse_query.filter(
            Warehouse.id == warehouse_id
        )

    warehouses = warehouse_query.order_by(
        Warehouse.code
    ).all()
    sales_records = (
        db.query(DailySale)
        .filter(DailySale.sale_date >= start_date)
        .filter(DailySale.sale_date <= today)
        .order_by(
            DailySale.product_id,
            DailySale.warehouse_id,
            DailySale.sale_date,
        )
        .all()
    )

    sales_by_pair = {}

    for sale in sales_records:
        key = (
            sale.product_id,
            sale.warehouse_id,
        )

        sales_by_pair.setdefault(
            key,
            {},
        )[sale.sale_date] = int(sale.quantity_sold)

    results = []
    insufficient_history = []

    latest_overall_date = max(
        (
            sale.sale_date
            for sale in sales_records
        ),
        default=None,
    )

    for product in products:
        for warehouse in warehouses:
            key = (
                product.id,
                warehouse.id,
            )

            pair_sales = sales_by_pair.get(
                key,
                {},
            )

            if not pair_sales:
                insufficient_history.append({
                    "product_id": product.id,
                    "sku": product.sku,
                    "warehouse_id": warehouse.id,
                    "warehouse_code": warehouse.code,
                    "reason": "No historical sales records.",
                    "recorded_days": 0,
                })
                continue

            latest_pair_date = max(pair_sales)

            # Build a continuous calendar series.
            # Missing dates are marked as missing, not zero demand.
            first_date = max(
                start_date,
                min(pair_sales),
            )

            expected_dates = [
                first_date + timedelta(days=offset)
                for offset in range(
                    (latest_pair_date - first_date).days + 1
                )
            ]

            missing_dates = [
                day
                for day in expected_dates
                if day not in pair_sales
            ]

            if missing_dates:
                insufficient_history.append({
                    "product_id": product.id,
                    "sku": product.sku,
                    "warehouse_id": warehouse.id,
                    "warehouse_code": warehouse.code,
                    "reason": (
                        "Historical daily sales contain "
                        "missing calendar dates."
                    ),
                    "recorded_days": len(pair_sales),
                    "missing_days": len(missing_dates),
                })
                continue

            history = [
                pair_sales[day]
                for day in expected_dates
            ]

            if len(history) < MINIMUM_HISTORY_DAYS:
                insufficient_history.append({
                    "product_id": product.id,
                    "sku": product.sku,
                    "warehouse_id": warehouse.id,
                    "warehouse_code": warehouse.code,
                    "reason": (
                        "Insufficient historical observations."
                    ),
                    "recorded_days": len(history),
                    "minimum_required_days": MINIMUM_HISTORY_DAYS,
                })
                continue

            effective_test_days = min(
                test_days,
                len(history) - MINIMUM_TRAINING_DAYS,
            )

            forecast_result = _forecast_pair(
                history,
                forecast_days,
                effective_test_days,
            )

            for item in forecast_result["forecast"]:
                forecast_date = (
                    latest_pair_date
                    + timedelta(days=item["day"])
                )

                item["forecast_date"] = forecast_date.isoformat()

            days_since_latest = (
                today - latest_pair_date
            ).days

            if days_since_latest == 0:
                freshness = "current"
            elif days_since_latest <= 2:
                freshness = "recent"
            else:
                freshness = "stale"

            results.append({
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "warehouse_id": warehouse.id,
                "warehouse_code": warehouse.code,
                "warehouse_city": warehouse.city,
                "historical_days": len(history),
                "first_sales_date": expected_dates[0].isoformat(),
                "last_sales_date": latest_pair_date.isoformat(),
                "data_freshness": freshness,
                "days_since_latest_sale": days_since_latest,
                **forecast_result,
            })

    results.sort(
        key=lambda item: (
            item["data_freshness"] == "stale",
            item["sku"],
            item["warehouse_code"],
        )
    )

    return {
        "forecast_horizon_days": forecast_days,
        "history_window_days": history_days,
        "backtest_days": test_days,
        "total_product_warehouse_pairs": (
            len(products) * len(warehouses)
        ),
        "successful_forecasts": len(results),
        "insufficient_history_count": len(insufficient_history),
        "latest_overall_sales_date": (
            latest_overall_date.isoformat()
            if latest_overall_date
            else None
        ),
        "data_freshness": (
            "stale"
            if latest_overall_date is None
            or (today - latest_overall_date).days > 2
            else (
                "current"
                if (today - latest_overall_date).days == 0
                else "recent"
            )
        ),
        "read_only": True,
        "model_selection_method": (
            "Lowest historical WAPE on a chronological holdout."
        ),
        "data": results,
        "insufficient_history": insufficient_history,
    }
