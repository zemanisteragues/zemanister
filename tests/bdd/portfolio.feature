@portfolio
Feature: Read the portfolio without entering the 3D world

  @mobile @nojs
  Scenario Outline: Follow a project on a phone with scripting disabled
    Given I am reading the project directory
    When I follow the "<project>" case study
    Then I see the same milestones as in the directory
    And the page fits my phone
    When I follow the link back to all projects
    Then I can find "<project>" in the directory again

    Examples:
      | project     |
      | dwll.ai     |
      | Zippo       |
      | Cheeta      |
      | Snake       |
      | Hive        |
      | Goat        |
      | Relay       |
      | Platypus    |
      | Stackwright |

  Scenario: Reach contact details with the keyboard
    Given I am reading the written portfolio
    When I use the first tab stop to skip navigation
    Then keyboard focus lands on the main content
    When I activate Contact with the keyboard
    Then I can email Vimanyu from the contact section

  @nojs
  Scenario: Keep a copy of the résumé for offline review
    Given I am reading the experience page
    When I follow the résumé link and download the PDF
    Then I receive a complete résumé PDF

  @game @college
  Scenario: A college link starts a separate visit and keeps unpublished work hidden
    Given I use a college invitation containing a draft preview flag
    When I start driving from the college welcome
    Then I arrive on Ceres with only published material
    When I start a new visit on the same device
    Then I am back on the Moon outside the college visit
