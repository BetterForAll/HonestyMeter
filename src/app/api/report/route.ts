import { NextResponse } from "next/server";
import { getOpenAiResponse } from "../../../../server/services/openai_service";
import { takeReport } from "../../../../server/services/daily_limit_service";
import { getConnection, getUserId } from "../../../../server/services/visitor_service";
import { getLimits } from "../../../../server/settings/limits";
import { LIMIT_MESSAGE } from "../../../../server/constants/limit_message";
import { STATUS_CODE } from "../../../../server/constants/status_code";
import { checkIsUrl } from "@/utils/utils";
import { formatUrl } from "../../../../server/utils/utils";
import clientPromise, {
  collectionName,
  dbName,
} from "../../../../server/mongodb/mongodb";
import { saveReport } from "../../../../server/services/saved_report_service";

const EXTRACT_API_URL = `https://api.worldnewsapi.com/extract-news?&api-key=${process.env.WORLD_NEWS_API_KEY}&url=`;
const MODERATION_URL = "https://api.openai.com/v1/moderations";
const URL_MAX_CHARACTERS = 2000;

export async function POST(request: Request) {
  const { reportMaxCharacters, isSignInRequired } = getLimits();
  const userId = await getUserId(request);

  if (isSignInRequired && !userId) {
    return refuse(LIMIT_MESSAGE.signIn, STATUS_CODE.UNAUTHORIZED);
  }

  const { text, isForPublishing = false } = (await request.json().catch(() => null)) || {};

  if (typeof text !== "string" || !text.trim()) {
    return refuse(LIMIT_MESSAGE.noText, STATUS_CODE.BAD_REQUEST);
  }

  if (text.length > reportMaxCharacters) {
    return refuse(
      LIMIT_MESSAGE.textTooLong(text.length, reportMaxCharacters),
      STATUS_CODE.TOO_LARGE
    );
  }

  // Too long to be handled as a link, and nothing the AI could read as an article
  if (text.length > URL_MAX_CHARACTERS && /^https?:\/\/\S+$/i.test(text.trim())) {
    return refuse(LIMIT_MESSAGE.linkUnreadable, STATUS_CODE.UNREADABLE);
  }

  const isUrl = text.length <= URL_MAX_CHARACTERS && checkIsUrl(text);
  let db: any;
  let permission: any;

  try {
    db = (await clientPromise).db(dbName);

    if (isUrl) {
      const existingReport = await db
        .collection(collectionName)
        .findOne({ articleLink: formatUrl(text) });

      if (existingReport?._id) {
        return NextResponse.json({ reportId: existingReport._id });
      }
    }

    permission = await takeReport(db, { userId, connection: getConnection(request) });
  } catch (error) {
    console.error("Daily limits cannot be reached:", error);

    return refuse(LIMIT_MESSAGE.reportsUnavailable, STATUS_CODE.UNAVAILABLE);
  }

  if (permission.refusedBy) {
    const { refusedBy, limit, retryAt } = permission;
    const message = refusedBy === "person" && !userId ? "signedOut" : refusedBy;

    return refuse(LIMIT_MESSAGE[message](limit), STATUS_CODE.TOO_MANY_REQUESTS, retryAt);
  }

  // From here on every step may cost money
  try {
    let textForAnalysis = text;
    let articleTitle = "";
    let articleDate = "";
    let articleLink = "";

    if (isUrl) {
      const extractResult = await getTextForAnalysisByUrl(text);

      if (!extractResult.articleText) {
        await permission.refund();

        return refuse(LIMIT_MESSAGE.linkUnreadable, STATUS_CODE.UNREADABLE);
      }

      textForAnalysis = extractResult.textForAnalysis;
      articleTitle = extractResult.articleTitle;
      articleDate = extractResult.articleDate;
      articleLink = extractResult.articleLink;

      if (textForAnalysis.length > reportMaxCharacters) {
        await permission.refund();

        return refuse(
          LIMIT_MESSAGE.linkTooLong(textForAnalysis.length, reportMaxCharacters),
          STATUS_CODE.TOO_LARGE
        );
      }
    }

    const responseText = await getOpenAiResponse(textForAnalysis);

    const parsedReport = JSON.parse(responseText);
    parsedReport.articleTitle = articleTitle;
    parsedReport.articleDate = new Date(articleDate);
    parsedReport.articleLink = articleLink;
    parsedReport.isUserGenerated = true;
    parsedReport.isHiddenFromFeed = !isForPublishing;

    let isModerationFailed = false;

    if (isForPublishing) {
      isModerationFailed = await checkIsModerationFailed(textForAnalysis);
    }

    if (isModerationFailed) {
      parsedReport.isModerationFailed = true;
    }

    const { insertedId: reportId } =
      (await saveReport(db, collectionName, parsedReport)) || {};

    return NextResponse.json({ reportId, isModerationFailed });
  } catch (error: any) {
    console.error(error);
    await permission.refund();

    return refuse(LIMIT_MESSAGE.reportFailed, STATUS_CODE.SERVER_ERROR);
  }
}

function refuse(error: string, status: number, retryAt?: Date) {
  return NextResponse.json({ error, retryAt }, { status });
}

async function checkIsModerationFailed(textForAnalysis: string) {
  const moderationHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
  };

  const moderationBody = JSON.stringify({
    input: textForAnalysis,
  });

  const moderationResponse = await fetch(MODERATION_URL, {
    method: "POST",
    headers: moderationHeaders,
    body: moderationBody,
  });

  if (!moderationResponse.ok) {
    throw new Error(
      `Moderation API request failed with status ${moderationResponse.status}`
    );
  }

  const moderationData = await moderationResponse.json();
  const isModerationFailed = moderationData?.result?.[0]?.flagged ?? false;

  return isModerationFailed;
}

async function getTextForAnalysisByUrl(url: string) {
  const formattedUrl = formatUrl(url);
  const extractTextResponse = await fetch(`${EXTRACT_API_URL}${formattedUrl}`);
  const {
    title: articleTitle,
    text: articleText,
    url: articleLink,
    publish_date: articleDate,
  } = (await extractTextResponse.json()) || {};
  const textForAnalysis = `TITLE: ${articleTitle} TEXT: ${articleText}`;

  return { textForAnalysis, articleText, articleTitle, articleDate, articleLink };
}
