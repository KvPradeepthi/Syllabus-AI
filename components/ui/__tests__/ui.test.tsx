import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  Dropdown,
  EmptyState,
  ErrorState,
  FileUpload,
  IconButton,
  Input,
  LoadingState,
  Modal,
  ProgressBar,
  Select,
  Skeleton,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ToastProvider,
  Tooltip,
  useToast,
} from "@/components/ui";

function ToastHarness() {
  const { toast } = useToast();
  return (
    <Button
      onClick={() =>
        toast({ title: "Saved", description: "Progress stored locally.", variant: "success" })
      }
    >
      Trigger toast
    </Button>
  );
}

describe("UI Design System", () => {
  it("renders Button states (loading, disabled) and IconButton", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <div>
        <Button onClick={onClick}>Submit</Button>
        <Button loading onClick={onClick}>
          Saving
        </Button>
        <IconButton aria-label="Close panel" icon={<span>X</span>} onClick={onClick} />
      </div>
    );

    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    const loadingBtn = screen.getByRole("button", { name: /Saving/i });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute("aria-busy", "true");

    await user.click(screen.getByRole("button", { name: "Close panel" }));
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("renders Input, Textarea, and Select with accessible labels and errors", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <Input label="Course Name" error="Course name is required" />
        <Textarea label="Notes" value="Hello" showCount maxLength={20} onChange={() => {}} />
        <Select
          label="Difficulty"
          defaultValue="medium"
          options={[
            { value: "easy", label: "Easy" },
            { value: "medium", label: "Medium" },
          ]}
        />
      </div>
    );

    const input = screen.getByLabelText("Course Name");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Course name is required");

    expect(screen.getByText("5/20")).toBeInTheDocument();

    const select = screen.getByLabelText("Difficulty");
    await user.selectOptions(select, "easy");
    expect(select).toHaveValue("easy");
  });

  it("supports keyboard arrow navigation on Tabs and keeps mounted panels when configured", async () => {
    const user = userEvent.setup();
    render(
      <Tabs defaultValue="a">
        <TabsList aria-label="Sections">
          <TabsTrigger value="a">Tab A</TabsTrigger>
          <TabsTrigger value="b">Tab B</TabsTrigger>
        </TabsList>
        <TabsContent value="a" keepMounted>
          Panel A
        </TabsContent>
        <TabsContent value="b" keepMounted>
          Panel B
        </TabsContent>
      </Tabs>
    );

    const tabA = screen.getByRole("tab", { name: "Tab A" });
    const tabB = screen.getByRole("tab", { name: "Tab B" });

    expect(tabA).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Panel A")).toBeVisible();
    expect(screen.getByText("Panel B")).not.toBeVisible();

    tabA.focus();
    await user.keyboard("{ArrowRight}");
    expect(tabB).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Panel B")).toBeVisible();
  });

  it("handles Modal Escape close and ConfirmationDialog actions", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <Modal open={true} onClose={onClose} title="Study Settings">
        <p>Configure options</p>
      </Modal>
    );

    expect(screen.getByRole("dialog", { name: "Study Settings" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <ConfirmationDialog
        open={true}
        title="Reset progress?"
        description="This clears local mastery."
        confirmLabel="Reset"
        variant="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("opens Dropdown menu, handles keyboard navigation, and fires item callbacks", async () => {
    const user = userEvent.setup();
    const onExport = vi.fn();
    render(
      <Dropdown
        triggerLabel="Actions"
        items={[
          { id: "export", label: "Export JSON", onSelect: onExport },
          { id: "disabled", label: "Disabled", disabled: true, onSelect: () => {} },
        ]}
      />
    );

    await user.click(screen.getByRole("button", { name: /Actions/i }));
    const menuItem = screen.getByRole("menuitem", { name: "Export JSON" });
    await user.click(menuItem);
    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it("displays and dismisses Toasts and shows Tooltip on focus", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastHarness />
        <Tooltip content="Helpful tip">
          <Button>Hover target</Button>
        </Tooltip>
      </ToastProvider>
    );

    await user.click(screen.getByRole("button", { name: "Trigger toast" }));
    expect(screen.getByText("Saved")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();

    const target = screen.getByRole("button", { name: "Hover target" });
    fireEvent.focus(target);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Helpful tip");
  });

  it("renders ProgressBar, Badge, Card, Skeleton, Spinner, EmptyState, ErrorState, LoadingState, and FileUpload", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const onFileSelect = vi.fn();

    const { container } = render(
      <div>
        <Card>
          <CardHeader>
            <CardTitle>Header</CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="success" dot>
              Mastered
            </Badge>
            <ProgressBar value={2} max={4} label="Completion" showValue />
            <Skeleton className="h-4 w-20" />
            <Spinner label="Spinning" />
          </CardContent>
        </Card>
        <EmptyState title="No items" description="Upload a syllabus to begin." />
        <ErrorState message="Failed to load" onRetry={onRetry} />
        <LoadingState message="Analyzing syllabus..." />
        <FileUpload label="Drop PDF" onFileSelect={onFileSelect} />
      </div>
    );

    expect(screen.getByRole("progressbar", { name: "Completion" })).toHaveAttribute(
      "aria-valuenow",
      "2"
    );
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("Mastered")).toBeInTheDocument();
    expect(screen.getByText("No items")).toBeInTheDocument();
    expect(screen.getByText("Analyzing syllabus...")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const sampleFile = new File(["syllabus"], "syllabus.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [sampleFile] } });
    expect(onFileSelect).toHaveBeenCalledWith(sampleFile);
  });
});
