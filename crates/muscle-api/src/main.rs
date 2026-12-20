//! Runs the API on AWS Lambda (behind a function URL or API Gateway) when started by the
//! Lambda runtime, and as a plain HTTP server on `PORT` (default 8080) otherwise.

use std::sync::Arc;

use muscle_api::{AppState, Config, MemoryStore, router};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .json()
        .init();
    let config = Config::from_env()?;
    // In-memory storage until the DynamoDB store lands: data is lost on restart.
    let app = router(AppState::new(config, Arc::new(MemoryStore::default())));

    if std::env::var("AWS_LAMBDA_RUNTIME_API").is_ok() {
        lambda_http::run(app).await
    } else {
        let port = std::env::var("PORT").unwrap_or_else(|_| "8080".to_owned());
        let listener = tokio::net::TcpListener::bind(("0.0.0.0", port.parse::<u16>()?)).await?;
        tracing::info!(%port, "listening");
        axum::serve(listener, app).await?;
        Ok(())
    }
}
