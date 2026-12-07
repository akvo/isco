import React from "react";
import { render, screen } from "@testing-library/react";
import MemberFeedbackBanner from "./MemberFeedbackBanner";

beforeAll(() => {
  window.matchMedia =
    window.matchMedia ||
    function () {
      return {
        matches: false,
        addListener: function () {},
        removeListener: function () {},
      };
    };
});

describe("MemberFeedbackBanner Component", () => {
  test("renders default empty text in content body when message is null or empty", () => {
    const { unmount } = render(
      <MemberFeedbackBanner message={null} activeLang="en" />
    );
    expect(screen.getByTestId("feedback-empty-box")).toBeInTheDocument();
    expect(
      screen.getByText(
        /No feedback recorded for this organisation in this monitoring round/i
      )
    ).toBeInTheDocument();
    unmount();

    render(<MemberFeedbackBanner message={{ message: "" }} activeLang="de" />);
    expect(
      screen.getByText(
        /Für diese Organisation wurde in dieser Monitoringrunde noch kein Feedback erfasst/i
      )
    ).toBeInTheDocument();
  });

  test("renders achievements and growth areas in separated styled boxes", () => {
    const message = {
      id: 101,
      year: 2024,
      message:
        "**Achievements:**\n85% direct sourcing achieved.\n\n**Growth area:**\nExpand living income coverage.",
    };

    render(<MemberFeedbackBanner message={message} activeLang="en" />);

    const region = screen.getByRole("region", {
      name: /Annual Reporting Feedback/i,
    });
    expect(region).toBeInTheDocument();

    expect(screen.getByTestId("feedback-achievements-box")).toBeInTheDocument();
    expect(
      screen.getByText(/85% direct sourcing achieved/i)
    ).toBeInTheDocument();

    expect(screen.getByTestId("feedback-growth-box")).toBeInTheDocument();
    expect(
      screen.getByText(/Expand living income coverage/i)
    ).toBeInTheDocument();

    expect(
      screen.getByText(/Annual Reporting Feedback \(2024\)/i)
    ).toBeInTheDocument();
  });

  test("renders fallback general message when structured markdown headers are missing", () => {
    const message = {
      id: 102,
      year: 2023,
      message:
        "Overall outstanding commitment across all supply chains without specific sub-headings.",
    };

    render(<MemberFeedbackBanner message={message} activeLang="en" />);

    expect(screen.getByTestId("feedback-general-box")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Overall outstanding commitment across all supply chains/i
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("feedback-achievements-box")
    ).not.toBeInTheDocument();
  });

  test("prefers matching translation when activeLang is de", () => {
    const message = {
      id: 103,
      year: 2024,
      message:
        "**Achievements:**\nEnglish achievements.\n\n**Growth area:**\nEnglish growth.",
      translations: [
        {
          language: "de",
          message:
            "**Achievements:**\nDeutsche Erfolge.\n\n**Growth area:**\nDeutscher Entwicklungsbereich.",
        },
      ],
    };

    render(<MemberFeedbackBanner message={message} activeLang="de" />);

    expect(screen.getByText(/Deutsche Erfolge/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Deutscher Entwicklungsbereich/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/English achievements/i)).not.toBeInTheDocument();
  });

  test("hides download template button for admin in header per Spec 010", () => {
    const onDownload = jest.fn();
    render(
      <MemberFeedbackBanner
        message={null}
        year={2024}
        isAdmin={true}
        onDownloadTemplate={onDownload}
      />
    );

    expect(
      screen.queryByTestId("download-feedback-template-btn")
    ).not.toBeInTheDocument();
  });

  test("hides year selector pills and displays only latest year summary per Spec 010", () => {
    const messages = [
      {
        id: 201,
        year: 2024,
        message:
          "**Achievements:**\n2024 achievements reached.\n\n**Growth area:**\n2024 growth needed.",
      },
      {
        id: 202,
        year: 2023,
        message:
          "**Achievements:**\n2023 baseline set.\n\n**Growth area:**\n2023 initial steps.",
      },
    ];

    render(<MemberFeedbackBanner messages={messages} activeLang="en" />);

    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByText(/2024 achievements reached/i)).toBeInTheDocument();
    expect(screen.queryByText(/2023 baseline set/i)).not.toBeInTheDocument();
  });
});
