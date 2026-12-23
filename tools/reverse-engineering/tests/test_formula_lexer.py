"""El tokenizador debe distinguir lo que una expresion regular confunde."""

from __future__ import annotations

import pytest

from metrocal_re.formula.lexer import LexError, significant, tokenize
from metrocal_re.formula.tokens import TokenKind


def kinds(formula: str) -> list[TokenKind]:
    return [t.kind for t in significant(tokenize(formula))]


def texts(formula: str) -> list[str]:
    return [t.text for t in significant(tokenize(formula))][:-1]


def test_recognizes_references_with_absolute_markers() -> None:
    assert texts("$A$1+B$2-$C3") == ["$A$1", "+", "B$2", "-", "$C3"]


def test_recognizes_quoted_sheet_names_with_parentheses() -> None:
    # `'kU(E)'!A1` rompe cualquier analisis ingenuo por parentesis.
    tokens = significant(tokenize("SUM('kU(E)'!$H$12:$H$19)"))
    assert tokens[0].kind is TokenKind.NAME
    assert tokens[2].kind is TokenKind.REFERENCE
    assert tokens[2].text == "'kU(E)'!$H$12:$H$19"


def test_a_range_is_a_single_token() -> None:
    assert texts("G40:G44") == ["G40:G44"]


def test_text_literal_containing_a_reference_is_not_a_reference() -> None:
    tokens = significant(tokenize('IF(A1="B2","B2",A1)'))
    references = [t.text for t in tokens if t.kind is TokenKind.REFERENCE]
    assert references == ["A1", "A1"]


def test_recognizes_error_literals() -> None:
    tokens = significant(tokenize("IFERROR(A1,#N/A)"))
    assert any(t.kind is TokenKind.ERROR and t.text == "#N/A" for t in tokens)


def test_recognizes_structured_references() -> None:
    tokens = significant(tokenize("tblBD_PatronMasa[[#This Row],[mpe]]"))
    assert tokens[0].kind is TokenKind.STRUCTURED
    assert tokens[0].text == "tblBD_PatronMasa[[#This Row],[mpe]]"


def test_recognizes_versioned_function_names() -> None:
    tokens = significant(tokenize("_xlfn.STDEV.S(A1:A5)"))
    assert tokens[0].kind is TokenKind.NAME
    assert tokens[0].text == "_xlfn.STDEV.S"


def test_rejects_characters_outside_the_language() -> None:
    for source in ["A1 $$ B2", "A1 ~ B2"]:
        with pytest.raises(LexError):
            tokenize(source)


def test_rejects_unterminated_text() -> None:
    with pytest.raises(LexError):
        tokenize('"sin cerrar')
