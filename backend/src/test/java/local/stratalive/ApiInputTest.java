package local.stratalive;

import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ApiInputTest {
  @Test void enabledStateMustBeExplicit() {
    try (var factory=Validation.buildDefaultValidatorFactory()) {
      var validator=factory.getValidator();
      assertFalse(validator.validate(new Api.EnabledInput(null)).isEmpty());
      assertTrue(validator.validate(new Api.EnabledInput(true)).isEmpty());
      assertTrue(validator.validate(new Api.EnabledInput(false)).isEmpty());
    }
  }
}
