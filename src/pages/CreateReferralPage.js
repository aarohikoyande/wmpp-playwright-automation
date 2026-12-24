"use strict";

const { Action } = require("./Action");

class CreateReferralPage extends Action {
    _blocked(section, action) {
        throw new Error(
            `WPB-T379 blocked: verified WMPP UI evidence is required for ${section} - ${action}.`,
        );
    }

    // TODO(WPB-T379): Verify page heading, field labels, radio labels, and Continue control.
    clickNewReferral() {
        return this._blocked("Placement Details", "New Referral navigation");
    }

    expectPlacementDetailsPage() {
        return this._blocked("Placement Details", "page heading");
    }

    selectPlacementType() {
        return this._blocked("Placement Details", "placement type control");
    }

    expectPlacementType() {
        return this._blocked("Placement Details", "selected placement type");
    }

    enterRequiredStartDate() {
        return this._blocked("Placement Details", "required start date field");
    }

    expectRequiredStartDate() {
        return this._blocked("Placement Details", "required start date value");
    }

    enterResponseRequiredByDate() {
        return this._blocked("Placement Details", "response-required-by date field");
    }

    expectResponseRequiredByDate() {
        return this._blocked("Placement Details", "response-required-by date value");
    }

    selectRadioOption() {
        return this._blocked("Placement Details", "question and radio option labels");
    }

    expectRadioOption() {
        return this._blocked("Placement Details", "selected radio option");
    }

    clickContinue() {
        return this._blocked("Wizard navigation", "Continue control");
    }

    // TODO(WPB-T379): Verify child field labels, input types, and option labels.
    expectChildDetailsPage() {
        return this._blocked("Child Details", "page heading");
    }

    enterChildInitials() {
        return this._blocked("Child Details", "initials field");
    }

    expectChildInitials() {
        return this._blocked("Child Details", "initials value");
    }

    enterChildReference() {
        return this._blocked("Child Details", "ID or reference field");
    }

    expectChildReference() {
        return this._blocked("Child Details", "ID or reference value");
    }

    enterChildAge() {
        return this._blocked("Child Details", "age field");
    }

    expectChildAge() {
        return this._blocked("Child Details", "age value");
    }

    selectChildGender() {
        return this._blocked("Child Details", "gender options");
    }

    expectChildGender() {
        return this._blocked("Child Details", "selected gender");
    }

    selectChildEthnicity() {
        return this._blocked("Child Details", "ethnicity options");
    }

    expectChildEthnicity() {
        return this._blocked("Child Details", "selected ethnicity");
    }

    selectPreferredLanguage() {
        return this._blocked("Child Details", "preferred-language options");
    }

    expectPreferredLanguage() {
        return this._blocked("Child Details", "selected preferred language");
    }

    selectReligion() {
        return this._blocked("Child Details", "religion options");
    }

    expectReligion() {
        return this._blocked("Child Details", "selected religion");
    }

    selectPlacementRestrictions() {
        return this._blocked("Child Details", "placement-restrictions options");
    }

    expectPlacementRestrictions() {
        return this._blocked("Child Details", "selected placement-restrictions option");
    }

    // TODO(WPB-T379): Verify support-needs labels and selection behavior.
    expectChildSupportNeedsPage() {
        return this._blocked("Child Support Needs", "page heading");
    }

    selectSupportNeeds() {
        return this._blocked("Child Support Needs", "support-needs options");
    }

    expectSupportNeeds() {
        return this._blocked("Child Support Needs", "selected support needs");
    }

    // TODO(WPB-T379): Verify the information field label and displayed-value behavior.
    expectImportantReferralInformationPage() {
        return this._blocked("Important Referral Information", "page heading");
    }

    enterImportantReferralInformation() {
        return this._blocked("Important Referral Information", "text field");
    }

    expectImportantReferralInformation() {
        return this._blocked("Important Referral Information", "field value");
    }

    // TODO(WPB-T379): Verify upload controls/states; the approved PDF path is provided by the fixture.
    expectUploadDocumentsPage() {
        return this._blocked("Document Upload", "page heading");
    }

    uploadApprovedDocument(_approvedSyntheticReferralDocumentPath) {
        return this._blocked("Document Upload", "verified file-upload control");
    }

    expectDocumentUploaded() {
        return this._blocked("Document Upload", "successful upload state");
    }

    expectUploadedDocumentsList() {
        return this._blocked("Document Upload", "uploaded documents list");
    }

    // TODO(WPB-T379): Select only these approved categories after verifying UI locators:
    // Category 1: Single accommodation with support; Category 2: Shared accommodation with support;
    // Category 3: Outreach support only; Category 4: Shared accommodation with sleep-in staff overnight.
    expectSelectCategoriesPage() {
        return this._blocked("Select Categories", "page heading");
    }

    selectApprovedCategories() {
        return this._blocked("Select Categories", "approved category labels");
    }

    expectSelectedCategories() {
        return this._blocked("Select Categories", "selected category state");
    }

    // TODO(WPB-T379): Verify provider controls and the empty-selectioContinue the read-only security audit of `IsolatedStructuralEvidenceCapture.js`.

    expectExcludeProvidersPage() {
        return this._blocked("Exclude Providers", "page heading");
    }

    leaveProvidersUnselected() {
        return this._blocked("Exclude Providers", "provider selection controls");
    }

    expectNoExcludedProviders() {
        return this._blocked("Exclude Providers", "unselected provider state");
    }

    // TODO(WPB-T379): Require explicit authorization and verified confirmation/reference UI.
    submitReferral() {
        return this._blocked("Referral Submission", "explicit authorization and verified submit control");
    }

    expectReferralCreated() {
        return this._blocked("Referral Submission", "success confirmation");
    }

    expectReferralReference() {
        return this._blocked("Referral Submission", "generated referral reference");
    }
}

module.exports = { CreateReferralPage };
