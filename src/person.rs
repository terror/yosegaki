use super::*;

#[derive(Debug, Eq, Ord, PartialEq, PartialOrd, Serialize)]
pub(crate) struct Person {
  #[serde(skip_serializing_if = "Option::is_none")]
  animal: Option<String>,
  color: String,
  name: String,
}

impl Person {
  pub(crate) fn from_value(value: &LoroValue) -> Option<Self> {
    let LoroValue::Map(map) = value else {
      return None;
    };

    let field = |key| match map.get(key) {
      Some(LoroValue::String(value)) => Some(value.to_string()),
      _ => None,
    };

    Some(Self {
      animal: field("animal"),
      color: field("color")?,
      name: field("name")?,
    })
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn from_value() {
    #[track_caller]
    fn case(fields: &[(&str, LoroValue)], expected: Option<Person>) {
      let value = fields
        .iter()
        .map(|(key, value)| ((*key).to_string(), value.clone()))
        .collect::<HashMap<String, LoroValue>>();

      assert_eq!(Person::from_value(&value.into()), expected);
    }

    case(
      &[
        ("anchor", 0.into()),
        ("animal", "baz".into()),
        ("color", "foo".into()),
        ("name", "bar".into()),
      ],
      Some(Person {
        animal: Some("baz".into()),
        color: "foo".into(),
        name: "bar".into(),
      }),
    );
    case(
      &[("color", "foo".into()), ("name", "bar".into())],
      Some(Person {
        animal: None,
        color: "foo".into(),
        name: "bar".into(),
      }),
    );
    case(&[("color", "foo".into())], None);
    case(&[("color", "foo".into()), ("name", 0.into())], None);

    assert_eq!(Person::from_value(&0.into()), None);
  }
}
