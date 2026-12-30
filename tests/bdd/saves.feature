@game @saves
Feature: Keep customizations on this device

  Scenario: Tune the suspension, return and restore factory settings
    Given I have started driving
    When I fit firm springs and the night cockpit
    Then the rover has firmer suspension and the night cockpit
    When I start a new visit on the same device
    Then the rover has firmer suspension and the night cockpit
    When I restore factory parts
    Then the standard suspension and cockpit are fitted
    When I start a new visit on the same device
    Then the standard suspension and cockpit are fitted

  Scenario: Play with custom parts when the device cannot save them
    Given there is no space to save garage settings
    And I have started driving
    When I fit firm springs and the night cockpit
    Then the garage explains that my changes last for this visit
    When I close and reopen the garage
    Then the rover has firmer suspension and the night cockpit
    When I start a new visit on the same device
    Then the standard suspension and cockpit are fitted

  @mobile
  Scenario: Edit across the end of a loop using touch controls
    Given I have started driving
    When I tap through to the studio from the pause menu
    And I record a reverse scratch on the last step followed by a forward scratch
    Then the scratch directions wrap around to the first step
    When I start a new visit on the same device
    And I tap through to the studio from the pause menu
    Then the scratch directions wrap around to the first step
    And playback is stopped
