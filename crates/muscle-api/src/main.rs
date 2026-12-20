//! Runs the API on AWS Lambda (behind CloudFront) when started by the Lambda runtime, and
//! as a plain HTTP server on `PORT` (default 8080) otherwise.
//!
//! On AWS (`PARAMETERS_PREFIX` set) the settings come from SSM and the data lives in the
//! DynamoDB table `TABLE_NAME`; locally, from environment variables and in memory.

use std::env;
use std::sync::Arc;

use muscle_api::{AppState, Config, DynamoStore, MemoryStore, UserStore, from_ssm, router};
use tracing_subscriber::EnvFilter;

type BoxError = Box<dyn std::error::Error + Send + Sync>;

#[tokio::main]
async fn main() -> Result<(), BoxError> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .json()
        .without_time()
        .init();
    let (config, store) = settings().await?;
    let app = router(AppState::new(config, store));

    if env::var("AWS_LAMBDA_RUNTIME_API").is_ok() {
        lambda_http::run(app).await
    } else {
        let port = env::var("PORT").unwrap_or_else(|_| "8080".to_owned());
        let listener = tokio::net::TcpListener::bind(("0.0.0.0", port.parse::<u16>()?)).await?;
        tracing::info!(%port, "listening");
        axum::serve(listener, app).await?;
        Ok(())
    }
}

async fn settings() -> Result<(Config, Arc<dyn UserStore>), BoxError> {
    match env::var("PARAMETERS_PREFIX") {
        Ok(prefix) => {
            let aws = aws_config::load_from_env().await;
            let config = from_ssm(&aws_sdk_ssm::Client::new(&aws), &prefix).await?;
            let table = env::var("TABLE_NAME")?;
            let store = DynamoStore::new(aws_sdk_dynamodb::Client::new(&aws), table);
            Ok((config, Arc::new(store)))
        }
        Err(_) => Ok((Config::from_env()?, Arc::new(MemoryStore::default()))),
    }
}
