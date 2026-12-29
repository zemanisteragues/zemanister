// Editorial details for the case studies. The short summaries, technologies, and destinations
// live in CONTENT. Examples describe the linked project pages or, for dwll.ai, the portfolio demo.
export const notes = {
  dwll: {
    description: 'Explore home matching at dwll.ai and try a fictional rental search in the portfolio to see how price, room count and walking time change a recommendation.',
    question: 'How much is a shorter walk worth?',
    sections: [
      ['Finding a home', 'A renter needs at least two rooms and wants to live near a station. One home is cheaper and another is closer. The recommendation depends on which requirements are firm and which the renter is willing to trade.'],
      ['A small demonstration', 'dwll.ai uses AI to match people with homes. The separate portfolio demo illustrates one part of the matching problem with four fictional listings and a simple sorting rule.'],
      // src/ui/projects/homes.ts, city()
      ['Try the trade-off', 'In the 3D portfolio, open the dwll.ai demo at Hangar Row. Choose two rooms and a short walk. At 800 credits, Birch wins with an 11-minute walk. Raise the limit to 1,000 and Dune wins with a four-minute walk. Keep that budget and switch to low rent to see Birch come back.'],
    ],
    related: 'relay',
  },
  zippo: {
    description: 'Inside Zippo, a native macOS IDE that brings a TextKit editor, terminal and Git tools together using SwiftUI, AppKit and Rust.',
    question: 'What does it take to review a change without leaving the editor?',
    sections: [
      ['One change, three views', 'Consider a small bug fix. You need the source file to edit the code, a terminal to reproduce the bug and a Git diff to review the patch. Zippo puts all three views in one Mac window.'],
      ['Native editing', 'The interface combines SwiftUI and AppKit. TextKit handles the code editor, and an interactive terminal lets you run the code you just wrote. The editor also includes an AI assistant.'],
      ['Reviewing the diff', 'Zippo runs Git commands in Rust. Once the fix works in the terminal, you can open the diff in the same window and check which lines will go into the commit.'],
    ],
    related: 'hive',
  },
  cheeta: {
    description: 'Explore the Cheeta language through a browser experiment that compares WebAssembly and WebGPU on the same image filters, pixel by pixel.',
    question: 'When is a GPU faster for an image filter?',
    sections: [
      ['Writing the filter once', 'A filter written in Cheeta can run in a browser on the CPU using WebAssembly or on the GPU using WebGPU. That makes it possible to compare the same work on different hardware.'],
      ['Checking the picture', 'The photo demo applies five filters in four different ways. It checks every pixel of the output, so you can tell whether the implementations produce the same image before comparing their timings.'],
      ['Accounting for data movement', 'An intermediate image becomes the input for the next filter. Compare the runs that keep those images on the GPU with the runs that move them between steps. The timings come from the device running the demo.'],
    ],
    demo: ['Try the photo demo', 'pipeline'],
    related: 'hive',
  },
  snake: {
    description: 'Snake is an open-source Rust scanner for local code review and CI. See how grouped findings and merge rules fit into a development workflow.',
    question: 'Which findings should stop a merge?',
    sections: [
      ['Review before a merge', 'A developer needs to know what to fix while working on a change. A team also needs a consistent way to decide whether that change can merge. Snake brings the same code checks to local development and continuous integration.'],
      ['Working offline', 'The Rust command-line tool scans code and reviews dependencies offline. Editor integrations bring findings into the development environment, and the report viewer opens in a browser.'],
      ['From alerts to a decision', 'Snake groups duplicate alerts for review. A team can then choose which kinds of findings should block a merge. This separates investigating a warning from deciding how it affects the build.'],
    ],
    related: 'goat',
  },
  hive: {
    description: 'Follow a Hive animation from vector artwork and keyframes on macOS to a compact editable project, a JavaScript web preview or SwiftUI playback.',
    question: 'How does an editable animation become an interactive web page?',
    sections: [
      ['Drawing and timing', 'In Hive, an animation starts with vector shapes on the Mac. Keyframes describe how the shapes change over time. Click interactions give the viewer a way to control what happens next.'],
      ['Keeping a project editable', 'The examples include two versions of the same project. The .hive file stores JSON, while .hivepack uses a compact representation. Open either in Hive to inspect the original layers and keyframes.'],
      ['Playing the result', 'Hive exports JavaScript modules for the web. The examples share a player, so you can try an interaction in the browser before opening its project file. A SwiftUI app can also play the animation.'],
    ],
    demo: ['Try the animations', '#examples'],
    related: 'zippo',
  },
  goat: {
    description: 'Goat uses local request files to share API tests between an editor, a desktop client and CI, with environments, assertions and collection runs.',
    question: 'How can the request you debug become the test that runs in CI?',
    sections: [
      ['Keeping the request', 'A request that reproduces a problem is useful beyond a single debugging session. Goat keeps requests in local files that can be shared across the desktop app, browser, editor and command line.'],
      ['Changing the environment', 'An environment holds the values that vary between runs. Assertions describe what the response should satisfy. Together they let you repeat a check against a different environment while keeping the same request definition.'],
      ['Running a collection', 'Group requests into a collection and use the command line to run it in continuous integration. The client also supports mock servers and protocols including HTTP, WebSocket and gRPC.'],
    ],
    related: 'snake',
  },
  relay: {
    description: 'See how Relay tracks a client request through assignment, delivery and two invoices, with a worked example for a small agency.',
    question: 'How much work is still unbilled after a partial invoice?',
    sections: [
      ['Keeping the agreement in view', 'In the sample workspace, a client asks for a weekly sales report. The agency assigns the request to Priya and records a ₹15,000 estimate. Relay keeps the estimate with the request through delivery.'],
      ['Two invoices, one request', 'Record the first invoice for ₹5,500. The difference from the estimate is ₹9,500. Recording a second invoice for that amount brings the difference to zero. Relay tracks invoices the agency has issued. The agency still handles payment separately.'],
      ['Following up', 'The overview flags requests that are overdue, unassigned or without an update for five days. The standalone workspace keeps records in the browser and supports separate CSV exports for requests and invoices.'],
    ],
    demo: ['Open the worked example', '#workflow'],
    related: 'platypus',
  },
  platypus: {
    description: 'How Platypus connects GitHub and GitLab events to tickets on a React project board, with PostgreSQL storage and configurable team workflows.',
    question: 'How does a pull request become a ticket on the team board?',
    sections: [
      ['Capturing a change', 'The project page shows a pull request about a mobile invitation loop becoming a ticket. A project lead chooses which pushes, pull requests or merge requests should create issues in Platypus.'],
      ['Connecting Git and the board', 'Platypus reads events from GitHub or GitLab without checking out the repository. Teams can also create tickets by hand, so a board can be useful before anyone connects a repository.'],
      ['Planning the work', 'Platypus stores issues in PostgreSQL and displays them on React boards with custom workflows, sprints and timeline views. The sample board keeps edits in the current browser tab so you can try it without a Git account.'],
    ],
    demo: ['Try the board', '#demo'],
    related: 'relay',
  },
  stackwright: {
    description: 'How Stackwright orders server provisioning, configuration over SSH and DNS changes in one dependency graph, with an interactive browser simulation.',
    question: 'When should a new server start receiving traffic?',
    sections: [
      ['Waiting for the service', 'A virtual machine can have an IP address before the application is ready. Publishing a DNS record as soon as the address exists could send visitors to a server that is still being configured.'],
      ['Expressing the order', 'Stackwright takes the host address from the virtual machine’s output. It then runs configuration tasks over SSH to install packages and start the service. Making the DNS record depend on those tasks puts all three stages in one plan.'],
      ['Testing the graph', 'The browser workbench simulates a smaller graph in memory. Change a greeting and see which steps need to run again to update a file and count its bytes. The simulation needs no cloud account.'],
    ],
    demo: ['Try the workbench', '#workbench'],
    related: 'goat',
  },
};
