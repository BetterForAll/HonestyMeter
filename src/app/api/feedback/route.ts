import { NextResponse } from "next/server";
import clientPromise, { dbName } from "../../../../server/mongodb/mongodb";
import { sanitizeStrings } from "../../../../server/utils/utils";
import { takeFeedback } from "../../../../server/services/daily_limit_service";
import { getConnection } from "../../../../server/services/visitor_service";
import { getLimits } from "../../../../server/settings/limits";
import { LIMIT_MESSAGE } from "../../../../server/constants/limit_message";
import { STATUS_CODE } from "../../../../server/constants/status_code";

const FEEDBACK_COLLECTION_NAME = "feedback";
const REPORT_ID_MAX_CHARACTERS = 100;

export async function POST(request: Request) {
  const { feedbackMaxCharacters } = getLimits();
  const { feedback, reportId = "" } = (await request.json().catch(() => null)) || {};

  if (typeof feedback !== "string" || typeof reportId !== "string") {
    return NextResponse.json(
      { error: LIMIT_MESSAGE.feedbackUnavailable },
      { status: STATUS_CODE.BAD_REQUEST }
    );
  }

  if (feedback.length > feedbackMaxCharacters || reportId.length > REPORT_ID_MAX_CHARACTERS) {
    return NextResponse.json(
      { error: LIMIT_MESSAGE.feedbackTooLong(feedbackMaxCharacters) },
      { status: STATUS_CODE.TOO_LARGE }
    );
  }

  try {
    const client = await clientPromise;
    const db = client.db(dbName);
    const permission: any = await takeFeedback(db, getConnection(request));

    if (permission.refusedBy) {
      const { limit, retryAt } = permission;

      return NextResponse.json(
        { error: LIMIT_MESSAGE.feedback(limit), retryAt },
        { status: STATUS_CODE.TOO_MANY_REQUESTS }
      );
    }

    const collection = db.collection(FEEDBACK_COLLECTION_NAME);
    const sanitizedFeedback = sanitizeStrings({ feedback, reportId });
    const result = await collection.insertOne(sanitizedFeedback);
    const savedFeedbackId = result.insertedId;

    return NextResponse.json({ status: "SUCCESS", savedFeedbackId });
  } catch (error) {
    console.error("Error saving feedback:", error);
    return NextResponse.json(
      { error: LIMIT_MESSAGE.feedbackUnavailable },
      { status: STATUS_CODE.UNAVAILABLE }
    );
  }
}
