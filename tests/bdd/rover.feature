@game
Feature: Take a break without losing control of the rover

  Scenario: Stop mid-drive and resume with the keyboard
    Given I have started driving
    When I drive forward
    And I pause the game
    Then pressing the accelerator leaves the rover and simulation still
    When I resume from the pause menu
    Then I can drive forward again

  Scenario Outline: Return to the same tool with the keyboard
    Given I have started driving
    When I open "<tool>" from the tools menu
    And I go back one level
    Then focus returns to "<tool>" while the game stays paused
    When I dismiss the tools menu
    Then I can drive forward again

    Examples:
      | tool           |
      | Rover garage   |
      | Travel journal |
      | Guitar & vinyl |

  @photo
  Scenario: Save a high quality photo and return to driving
    Given I have started driving at high quality and native resolution
    When I save a photo without the caption strip
    Then the downloaded PNG contains a full-resolution view of the Moon
    When I close photo mode
    Then I can drive forward again
