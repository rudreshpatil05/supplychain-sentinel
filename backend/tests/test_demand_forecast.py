
from datetime import date, timedelta

from app.models import DailySale, Product, Warehouse

from app.services.demand_forecast import (
    _calculate_mae,
    _calculate_rmse,
    _calculate_wape,
    _forecast_naive,
    _forecast_moving_average,
    _forecast_trend_adjusted,
    _select_best_model,
    generate_demand_forecasts,
)


def create_product_and_warehouse(db):
    product = Product(
        sku="FORECAST-001",
        name="Forecast Test Product",
        category="Testing",
        unit_cost=100,
        selling_price=150,
        reorder_point=50,
        safety_stock=20,
    )

    warehouse = Warehouse(
        code="WH-FORECAST",
        name="Forecast Test Warehouse",
        city="Pune",
        state="Maharashtra",
    )

    db.add_all([product, warehouse])
    db.commit()

    return product, warehouse


def add_daily_sales(
    db,
    product,
    warehouse,
    start_date,
    quantities,
    missing_days=None,
):
    missing_days = set(missing_days or [])

    for index, quantity in enumerate(quantities):
        if index in missing_days:
            continue

        db.add(
            DailySale(
                product_id=product.id,
                warehouse_id=warehouse.id,
                sale_date=start_date + timedelta(days=index),
                quantity_sold=quantity,
                revenue=quantity * 150,
            )
        )

    db.commit()


def test_calculates_mae_correctly():
    actual = [10, 20, 30]
    predicted = [12, 18, 33]

    assert round(
        _calculate_mae(actual, predicted),
        4,
    ) == 2.3333
def test_calculates_rmse_correctly():
    actual = [10, 20]
    predicted = [13, 24]

    expected = ((3 ** 2 + 4 ** 2) / 2) ** 0.5

    assert round(
        _calculate_rmse(actual, predicted),
        4,
    ) == round(expected, 4)


def test_wape_handles_zero_actual_demand():
    actual = [0, 0, 0]
    predicted = [2, 1, 3]

    assert _calculate_wape(actual, predicted) is None


def test_forecasting_models_produce_expected_results():
    history = [10] * 21

    naive = _forecast_naive(history, 3)
    moving_average = _forecast_moving_average(history, 3)
    trend = _forecast_trend_adjusted(history, 3)

    assert naive == [10.0, 10.0, 10.0]
    assert moving_average == [10.0, 10.0, 10.0]
    assert trend == [10.0, 10.0, 10.0]


def test_model_selection_returns_a_valid_model():
    history = [10] * 42

    result = _select_best_model(
        history,
        test_days=14,
    )

    assert result["selected_model"] in {
        "naive",
        "moving_average",
        "trend_adjusted",
    }

    assert len(result["evaluation"]) == 3


def test_generates_forecast_after_latest_sales_date(db):
    product, warehouse = create_product_and_warehouse(db)

    latest_date = date.today() - timedelta(days=5)
    first_date = latest_date - timedelta(days=41)

    add_daily_sales(
        db,
        product,
        warehouse,
        first_date,
        [10] * 42,
    )

    result = generate_demand_forecasts(
        db,
        forecast_days=7,
        history_days=56,
        test_days=14,
    )

    assert result["successful_forecasts"] == 1
    assert result["insufficient_history_count"] == 0

    forecast = result["data"][0]

    assert forecast["sku"] == "FORECAST-001"
    assert forecast["warehouse_code"] == "WH-FORECAST"

    assert forecast["last_sales_date"] == latest_date.isoformat()
    assert forecast["data_freshness"] == "stale"
    assert forecast["days_since_latest_sale"] == 5

    assert len(forecast["forecast"]) == 7

    expected_first_forecast_date = (
        latest_date + timedelta(days=1)
    ).isoformat()

    assert (
        forecast["forecast"][0]["forecast_date"]
        == expected_first_forecast_date
    )

    assert forecast["forecast"][0]["predicted_demand"] == 10.0

    assert result["read_only"] is True


def test_excludes_pair_with_missing_historical_dates(db):
    product, warehouse = create_product_and_warehouse(db)

    latest_date = date.today() - timedelta(days=1)
    first_date = latest_date - timedelta(days=41)

    add_daily_sales(
        db,
        product,
        warehouse,
        first_date,
        [10] * 42,
        missing_days={20},
    )

    result = generate_demand_forecasts(
        db,
        forecast_days=7,
        history_days=56,
        test_days=14,
    )

    assert result["successful_forecasts"] == 0
    assert result["insufficient_history_count"] == 1

    excluded = result["insufficient_history"][0]

    assert excluded["sku"] == "FORECAST-001"
    assert "missing calendar dates" in excluded["reason"]


def test_zero_demand_uses_fallback_model(db):
    product, warehouse = create_product_and_warehouse(db)

    latest_date = date.today() - timedelta(days=1)
    first_date = latest_date - timedelta(days=41)

    add_daily_sales(
        db,
        product,
        warehouse,
        first_date,
        [0] * 42,
    )

    result = generate_demand_forecasts(
        db,
        forecast_days=7,
        history_days=56,
        test_days=14,
    )

    assert result["successful_forecasts"] == 1

    forecast = result["data"][0]

    assert forecast["selected_model"] == "moving_average"
    assert forecast["total_forecast_demand"] == 0
    assert forecast["average_daily_forecast"] == 0

    assert "fallback" in forecast["selection_reason"].lower()


def test_backtest_uses_multiple_chronological_folds():
    from app.services.demand_forecast import _backtest_model

    history = [10] * 42

    result = _backtest_model(
        history,
        "moving_average",
        test_days=14,
    )

    assert result is not None
    assert result["folds"] == 2
    assert result["training_days_min"] == 28
    assert result["training_days_max"] == 35
    assert result["test_days_per_fold"] == 7
    assert result["total_test_observations"] == 14
    assert result["mae"] == 0
    assert result["wape_percentage"] == 0
