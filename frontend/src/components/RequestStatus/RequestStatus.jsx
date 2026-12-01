import "./RequestStatus.css";

function RequestStatus({ message, onRetry }) {
  return (
    <div className="request-status">
      <p role={onRetry ? "alert" : "status"}>{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export default RequestStatus;
