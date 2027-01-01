//! What the app says while the rekordbox part is not built in (feature `dj`).
use crate::*;
pub struct Dj;
pub fn open(_: &Cx) -> Result<Dj> { bail!("rekordbox is not in this version yet") }
pub fn songs(_: &Dj) -> Value { json!([]) }
pub async fn op(_: Ctx, _: &str, _: Value) -> Result<Value> { bail!("rekordbox is not in this version yet") }
