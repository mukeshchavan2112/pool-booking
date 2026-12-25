from html import escape
import logging
from urllib.parse import quote

import resend

from app.core.config import (
    get_settings,
    is_placeholder_email_from,
    is_placeholder_resend_api_key,
    is_valid_sender_email,
)
from app.core.exceptions import ServiceUnavailableError

logger = logging.getLogger(__name__)


class EmailDeliveryError(ServiceUnavailableError):
    """Raised when transactional email configuration is missing or delivery fails."""

    def __init__(self, detail: str = "Unable to send email at this time. Please try again later.") -> None:
        super().__init__(detail=detail)


def _build_frontend_link(path: str, raw_token: str) -> str:
    settings = get_settings()
    base_url = settings.effective_frontend_url.rstrip("/")
    encoded_token = quote(raw_token, safe="")
    normalized_path = path if path.startswith("/") else f"/{path}"
    return f"{base_url}{normalized_path}?token={encoded_token}"


def _send_email(*, to_email: str, subject: str, html_body: str, text_body: str) -> None:
    settings = get_settings()
    api_key = settings.RESEND_API_KEY.strip()
    sender = settings.EMAIL_FROM.strip()

    if (
        is_placeholder_resend_api_key(api_key)
        or is_placeholder_email_from(sender)
        or not is_valid_sender_email(sender)
    ):
        logger.error("Transactional email delivery attempted without valid Resend configuration")
        raise EmailDeliveryError()

    resend.api_key = api_key
    params: resend.Emails.SendParams = {
        "from": sender,
        "to": [to_email],
        "subject": subject,
        "html": html_body,
        "text": text_body,
    }

    try:
        resend.Emails.send(params)
    except EmailDeliveryError:
        raise
    except Exception as exc:
        # Never log recipient PII tokens, URLs, or API keys.
        logger.warning("Resend email delivery failed (%s)", type(exc).__name__)
        raise EmailDeliveryError() from exc


def send_verification_email(*, to_email: str, user_name: str, raw_token: str) -> None:
    """Send an account email-verification link containing the raw single-use token."""
    settings = get_settings()
    verify_url = _build_frontend_link("/verify-email", raw_token)
    safe_name = escape(user_name or "there")
    safe_url = escape(verify_url, quote=True)
    expire_hours = max(1, settings.EMAIL_VERIFICATION_EXPIRE_MINUTES // 60)

    subject = "Verify your CueSlot email address"
    html_body = (
        f"<p>Hi {safe_name},</p>"
        "<p>Thanks for signing up for CueSlot. Please verify your email address by clicking the link below:</p>"
        f'<p><a href="{safe_url}">Verify Email Address</a></p>'
        f"<p>This link expires in {expire_hours} hour(s) and can only be used once.</p>"
        "<p>If you did not create a CueSlot account, you can safely ignore this message.</p>"
    )
    text_body = (
        f"Hi {user_name or 'there'},\n\n"
        "Thanks for signing up for CueSlot. Verify your email address using this link:\n"
        f"{verify_url}\n\n"
        f"This link expires in {expire_hours} hour(s) and can only be used once.\n"
        "If you did not create a CueSlot account, you can safely ignore this message.\n"
    )
    _send_email(to_email=to_email, subject=subject, html_body=html_body, text_body=text_body)


def send_password_reset_email(*, to_email: str, user_name: str, raw_token: str) -> None:
    """Send a password-reset link containing the raw single-use token."""
    settings = get_settings()
    reset_url = _build_frontend_link("/reset-password", raw_token)
    safe_name = escape(user_name or "there")
    safe_url = escape(reset_url, quote=True)
    expire_minutes = settings.PASSWORD_RESET_EXPIRE_MINUTES

    subject = "Reset your CueSlot password"
    html_body = (
        f"<p>Hi {safe_name},</p>"
        "<p>We received a request to reset the password for your CueSlot account.</p>"
        f'<p><a href="{safe_url}">Reset Password</a></p>'
        f"<p>This link expires in {expire_minutes} minute(s) and can only be used once.</p>"
        "<p>If you did not request a password reset, you can safely ignore this message.</p>"
    )
    text_body = (
        f"Hi {user_name or 'there'},\n\n"
        "We received a request to reset the password for your CueSlot account. "
        "Use this link to choose a new password:\n"
        f"{reset_url}\n\n"
        f"This link expires in {expire_minutes} minute(s) and can only be used once.\n"
        "If you did not request a password reset, you can safely ignore this message.\n"
    )
    _send_email(to_email=to_email, subject=subject, html_body=html_body, text_body=text_body)
