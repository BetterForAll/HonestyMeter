<img src="./public/logo.png" alt="HonestyMeter - Truth Wins">

# Introduction

<i style="color: gray">
"By embracing HonestyMeter, you can join the vanguard of a movement that champions media objectivity and transparency. The more people who adopt this tool, the more we can create a well-informed society where the truth prevails over bias and misinformation". 
<a href="https://martechseries.com/predictive-ai/ai-platforms-machine-learning/honestymeter-ai-powered-pioneer-for-unbiased-media-integrity-and-transparency" target="_blank">
 Read full article in MTS
</a>
</i>

###

⭐ Support the Truth. Star HonestyMeter ⭐

####

HonestyMeter is a framework for evaluating objectivity and bias in media content, including text, images, audio, and video. It uses large language models to analyze the media content and identify manipulative techniques that may be present. The framework is capable of detecting over 100 different manipulation techniques, such as sensationalism, framing, and selective reporting, among others.The framework provides users with an overall objectivity score, feedback on manipulative techniques, and suggestions for improvement.

To see it HonestyMeter in action, you can watch<a href= "https://player.vimeo.com/video/820300228" target="popup"> short video demo</a> (7 seconds) or visit our website: [HonestyMeter.com](https://honestymeter.com)

**Note:** This is the very basic first experimental DEMO version, which currently only supports the analysis of text. Additional features and improvements will be added in near feature.

## Installation and Configuration

#####

1. Install required dependencies: npm install
2. Rename the `.env_example` file to `.env`: mv .env_example .env

3. Replace `OPEN_AI_KEY` with your OpenAI API key in the `.env` file.

4. Run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Usage

1. Paste the article text that you would like to analyze and press the submit button.

2. Wait for the server to respond (may take 30-180 seconds) and see your report.

## Daily limits

The server checks these before it pays for anything. Each one is an environment variable; without it, the default applies.
`0` closes completely. The day starts at midnight UTC.

| Variable | Default | What it limits |
|---|---|---|
| `REPORTS_PER_PERSON_PER_DAY` | 20 | New reports of one signed-in person, or of everybody who is not signed in on one connection |
| `REPORTS_PER_CONNECTION_PER_DAY` | 40 | New reports from one internet connection |
| `REPORTS_TOTAL_PER_DAY` | 300 | New reports of everybody together |
| `REPORT_MAX_CHARACTERS` | 100000 | Length of a text, or of the article behind a link |
| `REPORT_SIGN_IN_REQUIRED` | `false` | `true` refuses new reports without sign-in (today the pages of people offer them) |
| `FEEDBACK_PER_CONNECTION_PER_DAY` | 20 | Feedback messages from one internet connection |
| `FEEDBACK_MAX_CHARACTERS` | 5000 | Length of a feedback message |

- A failed report is given back to the person and the connection, at most as many times a day as their limit. It stays in the count for everybody.
- A link that already has a report opens that report and is not counted.
- The counts are in the MongoDB collection `daily_limit`. The site creates it, and the index that deletes old counts. If it cannot be reached, no report is started.
- A connection is recognised by the header `x-vercel-forwarded-for`, which Vercel writes itself. On another host, change `getConnection` in `server/services/visitor_service.js`; until then all visitors there share one count.

## Tests

They need Node.js 22.18 or newer and an empty MongoDB on your own machine. Nothing outside it is called.

```bash
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm test
```

## Contributing

If you would like to contribute to the development of the HonestyMeter framework,
please feel free to join disscussions, visit our [project page](https://github.com/users/BetterForAll/projects/1),
or open an issue on the repository.
We appreciate any feedback and contributions to help improve the framework and its usability.

## License

HonestyMeter is released under the [APACHE 2.0](./LICENSE) License.

For more information on the HonestyMeter framework and how it can help increase transparency and objectivity in media content, please see "about" page in our website [HonestyMeter.com/about](http://honestymeter.com/about)

#####

⭐ Support the Truth. Star HonestyMeter ⭐
