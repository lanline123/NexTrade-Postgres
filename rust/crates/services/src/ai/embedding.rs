//! 仅向租户自己启用的向量渠道发送查询和本租户候选问句，不发送答案。
use super::{channel, knowledge::KnowledgeHit};
use serde::Deserialize;

#[derive(Deserialize)]
struct Response {
    data: Vec<Vector>,
}
#[derive(Deserialize)]
struct Vector {
    index: usize,
    embedding: Vec<f64>,
}

fn cosine(a: &[f64], b: &[f64]) -> Option<f64> {
    if a.len() != b.len() {
        return None;
    }
    let dot = |x: &[f64], y: &[f64]| x.iter().zip(y).map(|(l, r)| l * r).sum::<f64>();
    let score = dot(a, b) / (dot(a, a) * dot(b, b)).sqrt();
    score.is_finite().then_some(score)
}

pub(super) async fn rerank(
    pool: &sqlx::PgPool,
    shop: i32,
    message: &str,
    hits: &mut [KnowledgeHit],
) -> Option<()> {
    let positions: Vec<_> = hits
        .iter()
        .enumerate()
        .filter(|(_, h)| h.shop_id == shop && !h.exact)
        .map(|(i, _)| i)
        .collect();
    if positions.len() < 2 || hits.iter().any(|h| h.exact) {
        return None;
    }
    let (id, model) = channel::resolve_capability_model(pool, shop, "embedding")
        .await
        .ok()?;
    let (base, 2, 1) = channel::load_channel_endpoint(pool, id, shop).await? else {
        return None;
    };
    let (key, _) = channel::load_channel_secret(pool, id).await.ok()?;
    if key.is_empty() {
        return None;
    }
    let mut input = vec![message];
    input.extend(positions.iter().map(|i| hits[*i].question.as_str()));
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(3))
        .build()
        .ok()?;
    let mut result = client
        .post(format!("{}/embeddings", base.trim_end_matches('/')))
        .bearer_auth(key)
        .json(&serde_json::json!({"model":model,"input":input}))
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json::<Response>()
        .await
        .ok()?
        .data;
    result.sort_by_key(|v| v.index);
    if result.len() != input.len() || result.iter().enumerate().any(|(i, v)| i != v.index) {
        return None;
    }
    let mut ranked = Vec::new();
    for (i, vector) in positions.iter().zip(&result[1..]) {
        ranked.push((
            cosine(&result[0].embedding, &vector.embedding)?,
            hits[*i].clone(),
        ));
    }
    ranked.sort_by(|a, b| b.0.total_cmp(&a.0));
    for (i, (_, hit)) in positions.into_iter().zip(ranked) {
        hits[i] = hit;
    }
    Some(())
}

#[cfg(test)]
mod tests {
    use super::cosine;
    #[test]
    fn cosine_requires_compatible_nonzero_vectors() {
        assert_eq!(cosine(&[1., 0.], &[2., 0.]), Some(1.));
        assert_eq!(cosine(&[1., 0.], &[0., 1.]), Some(0.));
        assert_eq!(cosine(&[0.], &[1.]), None);
        assert_eq!(cosine(&[1.], &[1., 1.]), None);
    }
}
